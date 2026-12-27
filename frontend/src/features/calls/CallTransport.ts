import type { CallInfo } from '@/services/apnaaApi';

export type MediaFlags = { muted: boolean; video: boolean; sharing: boolean };
export type Remote = MediaFlags & { stream: MediaStream; connected: boolean; weak: boolean };
type Signal = { type: string; peer: string; offer?: boolean; data: string };
type Link = {
  pc: RTCPeerConnection;
  remote: Remote;
  audio?: RTCRtpSender;
  video?: RTCRtpSender;
  offer: boolean;
  queue: Promise<void>;
  pending: RTCIceCandidateInit[];
  restart?: number;
  iceFlush?: number;
  iceBatch: RTCIceCandidateInit[];
};

const FALLBACK_ICE: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

// Merge partial peer-state updates so the store only re-renders once per batch.
function merge(a: Record<string, Remote>, b: Record<string, Remote>): Record<string, Remote> {
  if (Object.keys(a).length !== Object.keys(b).length) return b;
  for (const id of Object.keys(b)) {
    const pa = a[id], pb = b[id];
    if (!pa) return b;
    if (pa.connected !== pb.connected || pa.muted !== pb.muted || pa.video !== pb.video ||
      pa.sharing !== pb.sharing || pa.weak !== pb.weak || pa.stream !== pb.stream) return b;
  }
  return a; // nothing actually changed — reuse the reference to skip a React re-render
}

// One stable audio/video transceiver pair per member, even for audio-only starts.
// Replacing a camera or sharing the display doesn't need a second SDP negotiation.
export class CallTransport {
  private socket?: WebSocket;
  private links = new Map<string, Link>();
  private stopped = false;
  private retry?: number;
  private heartbeat?: number;
  private stats?: number;
  private attempts = 0;
  private flags: MediaFlags;
  private stream: MediaStream;
  private call: CallInfo;
  private report: (peers: Record<string, Remote>) => void;

  constructor(
    call: CallInfo,
    stream: MediaStream,
    flags: MediaFlags,
    report: (peers: Record<string, Remote>) => void,
  ) {
    this.call = call;
    this.stream = stream;
    this.flags = flags;
    this.report = report;
    this.connect();
    this.stats = window.setInterval(() => void this.measure(), 5000);
  }

  private lastPublished: Record<string, Remote> = {};

  private publish() {
    if (this.stopped) return;
    const next = Object.fromEntries([...this.links].map(([id, link]) => [id, { ...link.remote }]));
    const merged = merge(this.lastPublished, next);
    if (merged !== this.lastPublished) {
      this.lastPublished = merged;
      this.report(merged);
    }
  }

  private async measure() {
    for (const link of this.links.values()) {
      if (!link.remote.connected) continue;
      const stats = await link.pc.getStats().catch(() => null);
      let weak = false;
      stats?.forEach((row) => {
        if (row.type === 'candidate-pair' && row.nominated && row.currentRoundTripTime > 0.55) {
          weak = true;
        }
        if (row.type === 'inbound-rtp' && row.kind === 'audio' && row.jitter > 0.08) {
          weak = true;
        }
      });
      if (weak !== link.remote.weak) {
        link.remote.weak = weak;
        this.publish();
      }
    }
  }

  private connect() {
    if (this.stopped) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(
      `${proto}//${location.host}/api/v1/calls/${encodeURIComponent(this.call.id)}/signaling`,
    );
    this.socket = ws;
    const arm = () => {
      clearTimeout(this.heartbeat);
      this.heartbeat = window.setTimeout(() => ws.close(), 28000);
    };
    arm();
    ws.onopen = () => {
      if (this.stopped || this.socket !== ws) return;
      this.attempts = 0;
      arm();
      for (const id of this.links.keys()) this.send(id, 'media', this.flags);
    };
    ws.onclose = () => {
      if (this.stopped || this.socket !== ws) return;
      clearTimeout(this.heartbeat);
      // A working peer connection can keep sending media during a socket outage.
      this.retry = window.setTimeout(
        () => this.connect(),
        Math.min(6000, 600 * 2 ** this.attempts++),
      );
    };
    ws.onmessage = (event) => {
      if (this.stopped || this.socket !== ws) return;
      this.attempts = 0;
      arm();
      let frame: Signal;
      try {
        frame = JSON.parse(event.data) as Signal;
      } catch {
        return;
      }
      if (!frame.peer) return;
      if (frame.type === 'ready') {
        const existing = this.links.get(frame.peer);
        if (
          existing &&
          (existing.pc.connectionState === 'connected' ||
            existing.pc.connectionState === 'connecting' ||
            existing.pc.iceConnectionState === 'connected' ||
            existing.pc.iceConnectionState === 'completed')
        ) {
          // Keep healthy media flowing across signaling socket reconnects.
          existing.offer = !!frame.offer;
          this.send(frame.peer, 'media', this.flags);
          return;
        }
        this.create(frame.peer, !!frame.offer);
      }
      const link = this.links.get(frame.peer);
      if (!link) return;
      // Serialize offer, answer and trickle ICE, including candidates that arrive before SDP.
      link.queue = link.queue
        .then(async () => {
          if (this.links.get(frame.peer) === link && this.socket === ws) {
            await this.receive(frame, link);
          }
        })
        .catch(() => {
          if (this.links.get(frame.peer) === link && this.socket === ws) ws.close();
        });
    };
  }

  private send(target: string, type: string, payload: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ type, target, data: JSON.stringify(payload) }));
    }
  }

  private remove(id: string) {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    clearTimeout(link.restart);
    clearTimeout(link.iceFlush);
    link.pc.close();
    link.remote.stream.getTracks().forEach((track) => track.stop());
  }

  updateRoster(call: CallInfo) {
    this.call = call;
    for (const id of this.links.keys()) {
      if (!call.people.some((p) => p.id === id && p.state === 'joined')) {
        this.remove(id);
        this.publish();
      }
    }
  }

  private scheduleRestart(id: string, link: Link, delayMs: number) {
    clearTimeout(link.restart);
    link.restart = window.setTimeout(() => {
      if (this.links.get(id) !== link || link.remote.connected) return;
      if (link.offer) {
        if (link.pc.signalingState !== 'stable') {
          this.scheduleRestart(id, link, 1200);
          return;
        }
        link.queue = link.queue
          .then(() => this.offer(id, link, true))
          .catch(() => this.socket?.close());
      } else {
        this.send(id, 'restart', {});
      }
    }, delayMs);
  }

  private create(id: string, offer: boolean) {
    this.remove(id);
    const iceServers = this.call.ice_servers?.length ? this.call.ice_servers : FALLBACK_ICE;
    const pc = new RTCPeerConnection({
      iceServers,
      bundlePolicy: 'max-bundle',
      iceCandidatePoolSize: 1,
    });
    const local = this.stream;
    const options: RTCRtpTransceiverInit = { direction: 'sendrecv', streams: [local] };
    // Only the offerer creates m-lines. An answerer's addTransceiver() would
    // create separate, unassociated senders that never appear in the answer.
    const audio = offer ? pc.addTransceiver(local.getAudioTracks()[0] ?? 'audio', options).sender : undefined;
    const video = offer ? pc.addTransceiver(local.getVideoTracks()[0] ?? 'video', options).sender : undefined;
    const remote: Remote = {
      connected: false,
      stream: new MediaStream(),
      muted: false,
      video: false,
      sharing: false,
      weak: false,
    };
    const link: Link = { pc, remote, audio, video, offer, queue: Promise.resolve(), pending: [], iceBatch: [] };
    this.links.set(id, link);

    const handleState = () => {
      if (this.links.get(id) !== link) return;
      const connected =
        pc.connectionState === 'connected' ||
        pc.iceConnectionState === 'connected' ||
        pc.iceConnectionState === 'completed';
      const failed =
        pc.connectionState === 'failed' || pc.iceConnectionState === 'failed';
      const disconnected =
        pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected';
      remote.connected = connected;
      this.publish();
      if (connected) {
        clearTimeout(link.restart);
      } else if (failed) {
        this.scheduleRestart(id, link, 150);
      } else if (disconnected) {
        this.scheduleRestart(id, link, 2400);
      }
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.links.get(id) !== link) return;
      // Batch ICE candidates and flush together to reduce signaling round-trips.
      link.iceBatch.push(event.candidate.toJSON());
      if (link.iceFlush !== undefined) return;
      link.iceFlush = window.setTimeout(() => {
        link.iceFlush = undefined;
        if (this.links.get(id) !== link || !link.iceBatch.length) return;
        this.send(id, 'ice', link.iceBatch.splice(0));
      }, 5);
    };
    pc.ontrack = (event) => {
      if (this.links.get(id) !== link) return;
      // A mutated MediaStream keeps its identity and would be skipped by merge().
      remote.stream = new MediaStream([
        ...remote.stream.getTracks().filter(t => t.kind !== event.track.kind),
        event.track,
      ]);
      this.publish();
    };
    pc.onconnectionstatechange = handleState;
    pc.oniceconnectionstatechange = handleState;
    this.send(id, 'media', this.flags);
    this.publish();
  }

  private async offer(id: string, link: Link, restart = false) {
    if (link.pc.signalingState !== 'stable') return;
    const offer = await link.pc.createOffer({ iceRestart: restart });
    await link.pc.setLocalDescription(offer);
    if (this.links.get(id) === link) this.send(id, 'offer', offer);
  }

  private async receive(frame: Signal, link: Link) {
    const { peer: id, type } = frame;
    const { pc } = link;
    if (type === 'ready' || type === 'restart') {
      if (link.offer) await this.offer(id, link, type === 'restart');
      return;
    }
    const body = JSON.parse(frame.data);
    if (type === 'media') {
      link.remote.video = body.video === true;
      link.remote.muted = body.muted === true;
      link.remote.sharing = body.sharing === true;
      this.publish();
    } else if (type === 'ice') {
      for (const candidate of Array.isArray(body) ? body : [body]) {
        if (!pc.remoteDescription) link.pending.push(candidate);
        else await pc.addIceCandidate(candidate).catch(() => undefined);
      }
    } else if ((type === 'offer' && !link.offer) || (type === 'answer' && link.offer)) {
      if (body.type !== type) return;
      await pc.setRemoteDescription(body);
      if (type === 'offer') {
        // Bind local media to the transceivers associated with the remote offer.
        // Reserve both directions even on voice calls so camera upgrade works.
        await Promise.all(pc.getTransceivers().map(async transceiver => {
          const kind = transceiver.receiver.track.kind;
          if (transceiver.mid === null || (kind !== 'audio' && kind !== 'video')) return;
          transceiver.direction = 'sendrecv';
          link[kind] = transceiver.sender;
          const track = this.stream.getTracks().find(t => t.kind === kind) ?? null;
          await transceiver.sender.replaceTrack(track);
        }));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (this.links.get(id) === link) this.send(id, 'answer', answer);
      }
      for (const candidate of link.pending.splice(0)) {
        await pc.addIceCandidate(candidate).catch(() => undefined);
      }
    }
  }

  broadcast(flags: MediaFlags) {
    this.flags = flags;
    for (const id of this.links.keys()) this.send(id, 'media', flags);
  }

  async replace(kind: 'video' | 'audio', track: MediaStreamTrack | null, stream: MediaStream) {
    this.stream = stream;
    const results = await Promise.allSettled(
      [...this.links.values()].map((link) => link[kind]?.replaceTrack(track)),
    );
    if (results.some((x) => x.status === 'rejected')) this.socket?.close();
  }

  close() {
    this.stopped = true;
    clearTimeout(this.retry);
    clearTimeout(this.heartbeat);
    clearInterval(this.stats);
    this.socket?.close();
    for (const id of this.links.keys()) this.remove(id);
  }
}
