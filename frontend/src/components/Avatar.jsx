// Round profile photo. If there is no photo (or the link is broken) it shows the initials.

import { useEffect, useState } from "react";

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";

export default function Avatar({ user, size = 36, className = "" }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [user?.avatar]);

  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };

  if (user?.avatar && !failed) {
    return <img className={`avatar ${className}`} style={style} src={user.avatar} alt="" onError={() => setFailed(true)} />;
  }
  return <span className={`avatar initials ${className}`} style={style} aria-hidden="true">{initials(user?.name)}</span>;
}
