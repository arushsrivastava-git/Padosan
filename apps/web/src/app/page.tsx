import { HomeExperience } from "../components/home/HomeExperience";
import { WebAppProvider } from "../components/providers/WebAppProvider";

export default function HomePage() {
  return (
    <WebAppProvider>
      <HomeExperience />
    </WebAppProvider>
  );
}
