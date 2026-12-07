// Customer page: profile settings.

import Header from "../components/Header.jsx";
import ProfileSettings from "../components/ProfileSettings.jsx";

export default function Profile() {
  return (
    <>
      <Header />
      <main className="container">
        <h1 className="page-title">Profile settings</h1>
        <ProfileSettings area="customer" />
      </main>
    </>
  );
}
