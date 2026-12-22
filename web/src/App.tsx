import { BrowserRouter, Route, Routes } from "react-router";
import { AdminPage } from "./admin/AdminPage";
import { JoinPage } from "./join/JoinPage";
import { ListingPage } from "./listing/ListingPage";
import { ParentPage } from "./parent/ParentPage";
import { HomePage } from "./pages/HomePage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { TermsPage } from "./pages/TermsPage";
import { ProfilePage } from "./profile/ProfilePage";
import { SessionGate } from "./ConnectionProblem";
import { SessionProvider } from "./session";

export function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <SessionGate>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/join/:code?" element={<JoinPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/listing" element={<ListingPage />} />
            <Route path="/parent/:uid" element={<ParentPage />} />
            <Route path="/admin/:podId" element={<AdminPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </SessionGate>
      </BrowserRouter>
    </SessionProvider>
  );
}
