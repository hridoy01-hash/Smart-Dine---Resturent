// Shows a dish photo from its image link.
// If there is no link, or the link is broken, it shows the old emoji (or a plate) instead.

import { useState, useEffect } from "react";

export default function FoodPhoto({ image, emoji, name, className = "" }) {
  const [failed, setFailed] = useState(false);

  // try again when the link changes (for example while the admin is typing it)
  useEffect(() => { setFailed(false); }, [image]);

  if (image && !failed) {
    return (
      <img
        className={`food-photo ${className}`}
        src={image}
        alt={name || ""}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return <span className={`food-photo placeholder ${className}`} aria-hidden="true">{emoji || "🍽️"}</span>;
}
