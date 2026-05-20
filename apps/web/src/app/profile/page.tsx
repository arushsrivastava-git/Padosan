import { ProfilePageExperience } from "../../components/profile/ProfilePageExperience";
import { WebAppProvider } from "../../components/providers/WebAppProvider";

export default function ProfilePage() {
  return (
    <WebAppProvider>
      <ProfilePageExperience />
    </WebAppProvider>
  );
}
