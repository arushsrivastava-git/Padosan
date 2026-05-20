import { AccountSettingsPageExperience } from "../../components/profile/AccountSettingsPageExperience";
import { WebAppProvider } from "../../components/providers/WebAppProvider";

export default function AccountSettingsPage() {
  return (
    <WebAppProvider>
      <AccountSettingsPageExperience />
    </WebAppProvider>
  );
}
