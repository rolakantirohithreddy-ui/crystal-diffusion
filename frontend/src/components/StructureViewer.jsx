function projectSite(site, index) {
  const [x, y, z] = site.frac_coords;
  return {
    id: `${site.element}-${index}`,
    element: site.element,
    x: 40 + x * 240 + z * 18,
    y: 230 - y * 180 - z * 36,
    size: 8 + z * 6,
  };
}

export default function StructureViewer({ generation }) {
  if (!generation) {
    return (
      <div className="viewer-card viewer-card--empty">
        <div className="eyebrow">Structure View</div>
        <h3>Awaiting generation</h3>
        <p>The accepted crystal structure and CIF metadata will appear here after sampling completes.</p>
      </div>
    );
  }

  const points = generation.structure.sites.map(projectSite).sort((left, right) => left.size - right.size);

  return (
    <div className="viewer-card">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">Accepted Structure</div>
          <h3>{generation.structure.formula}</h3>
        </div>
        <div className={generation.metadata.validity ? "status-badge is-good" : "status-badge is-warn"}>
          {generation.metadata.validity ? "Validated" : "Review"}
        </div>
      </div>

      <div className="viewer-stage">
        <svg viewBox="0 0 320 260" className="viewer-svg" aria-label="Crystal structure preview">
          <defs>
            <linearGradient id="viewer-line" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(111, 215, 255, 0.9)" />
              <stop offset="100%" stopColor="rgba(255, 198, 117, 0.85)" />
            </linearGradient>
          </defs>
          {points.map((point, index) =>
            points.slice(index + 1).map((target) => (
              <line
                key={`${point.id}-${target.id}`}
                x1={point.x}
                y1={point.y}
                x2={target.x}
                y2={target.y}
                stroke="url(#viewer-line)"
                strokeOpacity="0.18"
              />
            )),
          )}
          {points.map((point) => (
            <g key={point.id}>
              <circle cx={point.x} cy={point.y} r={point.size + 6} fill="rgba(92, 229, 255, 0.12)" />
              <circle cx={point.x} cy={point.y} r={point.size} className="viewer-atom" />
              <text x={point.x} y={point.y + 4} textAnchor="middle" className="viewer-label">
                {point.element}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <div className="stats-grid">
        <article>
          <span>Volume</span>
          <strong>{generation.metadata.volume.toFixed(2)}</strong>
        </article>
        <article>
          <span>Density</span>
          <strong>{generation.metadata.density.toFixed(2)}</strong>
        </article>
        <article>
          <span>Min distance</span>
          <strong>{generation.metadata.min_interatomic_distance.toFixed(2)}</strong>
        </article>
        <article>
          <span>Space group</span>
          <strong>{generation.metadata.space_group}</strong>
        </article>
      </div>

      <details className="cif-panel">
        <summary>Output CIF</summary>
        <pre>{generation.output_cif}</pre>
      </details>
    </div>
  );
}
