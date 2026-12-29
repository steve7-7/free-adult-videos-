export default function CategoryLabel({ category, className = "" }) {
  const rawName = typeof category === "string" ? category : category?.name;
  const name = String(rawName || "Featured").trim();
  const plainName = name.replace(/^#/, "");
  const label = name.startsWith("#") ? name : `#${name}`;

  return (
    <span className={`category-label ${className}`.trim()}>
      <span className="category-letter" aria-hidden="true">
        {plainName.charAt(0).toUpperCase() || "?"}
      </span>
      <span className="category-item-name">{label}</span>
    </span>
  );
}
