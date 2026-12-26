import { ClientOnlyGame } from "@/components/ClientOnlyGame";
import { HomeIntro } from "@/components/HomeIntro";

export default function Home() {
  return (
    <>
      <ClientOnlyGame />
      <HomeIntro />
    </>
  );
}
