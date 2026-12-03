// Shows a rating like ★★★★☆  (value = 1 to 5)

export default function Stars({ value }) {
  return (
    <span className="stars" aria-label={`${value} out of 5 stars`}>
      {"★".repeat(value)}{"☆".repeat(5 - value)}
    </span>
  );
}
