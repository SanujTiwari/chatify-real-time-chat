import FriendNotifications from "./FriendNotifications";

function ProfileHeader() {
  return (
    <div className="p-6 border-b border-slate-700/50">
      <div className="flex items-center justify-between">
        <span className="text-xl font-bold tracking-wide text-slate-100">Chatify</span>

        <FriendNotifications />
      </div>
    </div>
  );
}
export default ProfileHeader;
