# Chatify

Video calls require HTTPS (or localhost), camera/microphone permission, and
potentially a configured TURN relay for restrictive networks. Screen sharing
uses the browser's screen-capture API; availability and what can be shared
depend on the browser and operating system, particularly on phones.

Message ticks indicate sent (one), received by a signed-in client (two), and
read in a visible conversation (blue). Older messages without receipts remain
marked as sent until a receiving client synchronizes them.

## Updates and calls

The bottom navigation opens Chats, Updates, Calls, and Settings. Use the new
chat button to find contacts. Updates support text and JPEG, PNG, WebP, MP4,
WebM, or QuickTime media up to 8 MB per post. Posts expire after 24 hours;
expired posts are inaccessible immediately and are removed by MongoDB's TTL
index. Status privacy applies to new posts and is limited to current friends.
Viewers can react or reply in chat, and owners can see who viewed each post.

Calls shows persisted incoming and outgoing attempts made after this feature
was added, their outcomes, and durations
when connected. Calls interrupted by a server restart are marked interrupted;
call signaling and recovery assume a single server instance.

Settings contains the profile editor and a light/dark appearance choice. The
appearance preference is saved in browser storage on the current device.
Open Notifications in Settings to change notification preferences; Logout is
at the bottom of Settings.
