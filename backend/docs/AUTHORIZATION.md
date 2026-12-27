# Authorization policy

families.permit loads membership from the database on every protected family operation. Owner and administrator may rename a family, invite, revoke invitations and remove ordinary members. Only the owner may change roles or remove an administrator. An ownership transfer demotes the former owner to administrator in the same transaction. Removing the owner is forbidden.

Invitation acceptance and rejection require the recipient account. The 48-hour invitation must still be pending. Acceptance checks issuer privileges again. Demotion and removal close affected invitations.

Device routes restrict mutation to the session device except that a user can revoke another device on their account. Family directory and package claims require both users in the family. Claims lock one unused package. Messages and call signaling also require conversation membership. Only the recipient can accept or reject a call. Either participant may end it.

Family entries and finalized attachments are family-wide. Do not use family storage for a restricted direct-chat file unless a separate access policy is added. Only authors edit entries and close activities. Removing a member cascades conversation links. Rejoining does not restore those links.
