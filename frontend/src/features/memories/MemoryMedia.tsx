import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChevronLeft, ChevronRight, Download, FileText, Mic } from 'lucide-react';
import type { MemoryFile, MemoryItem } from '@/types/domain';
import { fileKind, openFile } from '@/services/memoryMedia';
import './memory-media.css';

export function FilePreview({ file, editing = false }: { file: MemoryFile; editing?: boolean }) {
  const { data, isError, refetch } = useQuery({
    queryKey: ['memory-media', file.remote?.parts[0] ?? file.id],
    queryFn: () => openFile(file), staleTime: Infinity, gcTime: 30000, retry: false,
  });
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!data) return;
    const objectUrl = URL.createObjectURL(data);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [data]);
  const kind = fileKind(file.type);
  const [unsupported, setUnsupported] = useState(false);
  if (isError) return <div className="memory-paper">
    <p>Couldn’t open this attachment.</p>
    <button type="button" onClick={() => void refetch()}>Try again</button>
  </div>;
  if (!url) return file.thumbnail ? <img src={file.thumbnail} alt={file.name}/> : <small role="status">Opening file…</small>;
  const label = file.caption || file.name;
  return <>
    {kind === 'photo' && !unsupported ? <img alt={label} src={url} onError={() => setUnsupported(true)}/> :
      kind === 'video' && !unsupported ? <video controls playsInline preload="metadata" aria-label={label}
        src={url} onError={() => setUnsupported(true)} /> :
        <div className="memory-paper">
          {kind === 'audio' ? <Mic/> : <FileText/>}
          <strong>{file.name}</strong>
          {kind === 'audio' && !unsupported && <audio controls preload="metadata" aria-label={label}
            src={url} onError={() => setUnsupported(true)}/>}
          {unsupported && <small>This browser can’t preview this format.</small>}
        </div>}
    {!editing && <a className="memory-download" href={url} download={file.name}
      aria-label={'Download ' + file.name} title={'Download ' + file.name}><Download size={16} /></a>}
  </>;
}

export function MemoryMedia({item, interactive = true}: {
  item: Pick<MemoryItem,'files'|'title'|'coverImageUrl'|'story'|'voiceTranscriptPreview'|'authorName'>;
  interactive?: boolean;
}) {
  const files = item.files ?? [];
  const [page, setPage] = useState(0);
  const index = page < files.length ? page : 0;
  const file = files[index];
  return <figure className="memory-media">
    <div className="memory-stage">
      {file && interactive ? <FilePreview key={file.id} file={file} /> :
        item.coverImageUrl ? <img src={item.coverImageUrl} alt={item.title} loading="lazy" /> :
          <div className="memory-paper">
            <BookOpen size={30}/>
            <strong>{item.title}</strong>
            <p>{item.voiceTranscriptPreview || item.story}</p>
          </div>}
    </div>
    <figcaption>
      <span>{file?.caption || 'Shared by ' + item.authorName}</span>
      {files.length > 1 && <div>
        <button type="button" disabled={!interactive} aria-label="Previous attachment"
          onClick={() => setPage((index + files.length - 1) % files.length)}><ChevronLeft size={16}/></button>
        {index + 1} / {files.length}
        <button type="button" disabled={!interactive} aria-label="Next attachment"
          onClick={() => setPage((index + 1) % files.length)}><ChevronRight size={16}/></button>
      </div>}
    </figcaption>
  </figure>;
}

export function MemoryPeople({item}: {item: MemoryItem}) {
  return item.people?.length ? <p className="memory-people">With {item.people.join(', ')}</p> : null;
}
