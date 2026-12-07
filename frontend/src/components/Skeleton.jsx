// Shimmering grey shapes shown while data is coming from the backend.

export function Bone({ w = "100%", h = 14, r = 8, className = "", style }) {
  return <span className={`bone ${className}`} style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}

// The wrapper tells screen readers that something is loading.
function Loading({ children, className = "" }) {
  return <div className={className} role="status" aria-label="Loading" aria-busy="true">{children}</div>;
}

export function OrderCardSkeleton() {
  return (
    <div className="order-card sk-card">
      <div className="order-top">
        <div style={{ display: "flex", gap: ".8rem", alignItems: "center", flex: 1 }}>
          <Bone w={56} h={56} r={14} />
          <div style={{ display: "grid", gap: ".45rem", flex: 1 }}>
            <Bone w="55%" h={16} />
            <Bone w="35%" h={12} />
          </div>
        </div>
        <Bone w={64} h={20} />
      </div>
      <Bone h={10} r={999} />
      <div style={{ display: "grid", gap: ".55rem" }}>
        <Bone w="80%" /><Bone w="65%" /><Bone w="72%" />
      </div>
      <Bone h={42} r={10} />
    </div>
  );
}

export function OrdersSkeleton({ count = 4, grid = false }) {
  return (
    <Loading className={grid ? "orders-grid" : ""}>
      {Array.from({ length: count }, (_, i) => <OrderCardSkeleton key={i} />)}
    </Loading>
  );
}

export function MenuSkeleton({ count = 6 }) {
  return (
    <Loading className="menu-grid">
      {Array.from({ length: count }, (_, i) => (
        <div className="dish sk-card" key={i}>
          <Bone h={150} r={0} />
          <div className="dish-body" style={{ gap: ".55rem" }}>
            <Bone w="70%" h={16} />
            <Bone w="95%" h={11} />
            <Bone w="60%" h={11} />
            <div className="dish-foot"><Bone w={56} h={18} /><Bone w={64} h={32} r={10} /></div>
          </div>
        </div>
      ))}
    </Loading>
  );
}

export function TableSkeleton({ rows = 5, cols = 4 }) {
  return (
    <Loading className="table-wrap">
      <table>
        <thead><tr>{Array.from({ length: cols }, (_, i) => <th key={i}><Bone w={70} h={10} /></th>)}</tr></thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r}>
              {Array.from({ length: cols }, (_, c) => (
                <td key={c}><Bone w={c === 0 ? "75%" : `${45 + ((r * 7 + c * 13) % 40)}%`} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Loading>
  );
}

export function StatsSkeleton({ count = 4 }) {
  return (
    <Loading className="stat-grid">
      {Array.from({ length: count }, (_, i) => (
        <div className="stat-card sk-card" key={i} style={{ display: "grid", gap: ".6rem" }}>
          <Bone w="50%" h={11} /><Bone w="70%" h={26} /><Bone w="40%" h={11} />
        </div>
      ))}
    </Loading>
  );
}

export function AnalyticsSkeleton() {
  return (
    <>
      <StatsSkeleton count={7} />
      <div className="two-col">
        {[0, 1].map((p) => (
          <div className="panel sk-card" key={p}>
            <Bone w="40%" h={16} style={{ marginBottom: "1.2rem" }} />
            <div className="bars">
              {[60, 110, 80, 140, 95, 120, 70].map((h, i) => <div className="bar-col" key={i}><Bone h={h} r={6} /></div>)}
            </div>
          </div>
        ))}
      </div>
      <div className="two-col">
        {[0, 1].map((p) => (
          <div className="panel sk-card" key={p} style={{ display: "grid", gap: ".9rem" }}>
            <Bone w="45%" h={16} />
            {[0, 1, 2, 3].map((i) => <div key={i} style={{ display: "grid", gap: ".35rem" }}><Bone w="80%" /><Bone h={8} r={999} /></div>)}
          </div>
        ))}
      </div>
    </>
  );
}

export function HistorySkeleton() {
  return (
    <Loading className="history-list">
      {[0, 1].map((i) => (
        <div className="sk-history" key={i}><Bone w="50%" /><Bone w="80%" h={11} /><Bone w={90} h={18} r={999} /></div>
      ))}
    </Loading>
  );
}

export function ProfileSkeleton() {
  return (
    <Loading className="profile-grid">
      <div className="panel sk-card" style={{ display: "grid", gap: "1rem", justifyItems: "center" }}>
        <Bone w={96} h={96} r={999} /><Bone w="60%" h={18} /><Bone w="40%" />
      </div>
      <div className="panel sk-card" style={{ display: "grid", gap: "1rem" }}>
        <Bone w="35%" h={18} /><Bone h={42} r={10} /><Bone h={42} r={10} /><Bone h={42} r={10} /><Bone w={140} h={42} r={10} />
      </div>
    </Loading>
  );
}
