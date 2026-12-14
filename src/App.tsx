import Header from "./components/Header";
import Hero from "./components/Hero";
import Overview from "./components/Overview";
import AvalancheLab from "./components/AvalancheLab";
import FileIntegrity from "./components/FileIntegrity";
import DefenseStack from "./components/DefenseStack";
import StreamSimulator from "./components/StreamSimulator";
import CodeLibrary from "./components/CodeLibrary";
import DeployKit from "./components/DeployKit";
import ReadinessChecklist from "./components/ReadinessChecklist";
import Footer from "./components/Footer";

export default function App() {
  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-ink">
      <a
        href="#main"
        className="sr-only fixed left-4 top-4 z-[60] rounded-full bg-forest px-4 py-2 text-xs font-semibold text-cream focus:not-sr-only"
      >
        Chuyển đến nội dung
      </a>
      <Header />
      <main id="main" className="pt-[72px]">
        <Hero />
        <Overview />
        <AvalancheLab />
        <FileIntegrity />
        <DefenseStack />
        <StreamSimulator />
        <CodeLibrary />
        <DeployKit />
        <ReadinessChecklist />
      </main>
      <Footer />
    </div>
  );
}
