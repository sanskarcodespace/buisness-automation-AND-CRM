"use client";
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Legend,
  BarChart,
  Bar,
  FunnelChart,
  Funnel,
  LabelList,
} from "recharts";
import { channels, type Analysis, values } from "./analytics";
const palette = ["#07966f", "#7184ed", "#dfa046", "#53b9cb"];
export default function Plots({
  stats,
  extra,
}: {
  stats: Analysis;
  extra: boolean;
}) {
  const { series, rows, now } = stats;
  const tip = (
    <Tooltip
      contentStyle={{
        background: "var(--paper)",
        border: "1px solid var(--edge)",
        borderRadius: 10,
        color: "var(--fg)",
      }}
      itemStyle={{ color: "var(--fg)" }}
      cursor={{ fill: "#86a89c20" }}
    />
  );
  const axes = (
    <>
      <CartesianGrid
        vertical={false}
        stroke="var(--edge)"
        strokeDasharray="4 4"
      />
      <XAxis
        dataKey="label"
        tickLine={false}
        axisLine={false}
        minTickGap={25}
      />
      <YAxis
        width={48}
        tickLine={false}
        axisLine={false}
        tickFormatter={(v) => (v >= 1000 ? v / 1000 + "k" : v)}
      />
      {tip}
      <Legend iconType="circle" />
    </>
  );
  function chart(title: string, graph: React.ReactElement, empty = false) {
    return (
      <div className="dp" key={title}>
        <h3>{title}</h3>
        {(!rows.length && !(now[1] && /Lead|Revenue|funnel/.test(title))) ||
        empty ? (
          <div className="dz">
            No {title.toLowerCase()} data for this period
          </div>
        ) : (
          <div className="dg">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              {graph}
            </ResponsiveContainer>
          </div>
        )}
      </div>
    );
  }
  if (!extra)
    return (
      <div className="dpair">
        {chart(
          "Conversation activity",
          <AreaChart data={series}>
            {axes}
            <Area
              type="monotone"
              dataKey="Conversations"
              stroke={palette[0]}
              strokeWidth={2.5}
              fill={palette[0]}
              fillOpacity={0.11}
            />
          </AreaChart>,
        )}
        {chart(
          "Lead generation",
          <LineChart data={series}>
            {axes}
            <Line
              type="monotone"
              dataKey="Leads"
              stroke={palette[1]}
              strokeWidth={2.5}
              dot={false}
            />
          </LineChart>,
        )}
      </div>
    );
  const split = channels.map((name, i) => ({
    name,
    fill: palette[i],
    value: rows.filter((r) => r.channel === name).length,
  }));
  const funnel = ["Leads", "Qualified", "Won"].map((name, i) => ({
    name,
    fill: palette[i],
    value: now[i + 1],
  }));
  const speed = ["AI", "Human"].map((label, i) => {
    const group = rows.filter((r) => r.ai === (i === 0));
    return {
      label,
      Seconds: group.length ? values(group)[5] : null,
      fill: palette[i],
    };
  });
  const heat = Array.from({ length: 42 }, () => 0);
  rows.forEach(
    (r) =>
      heat[
        ((new Date(r.date).getUTCDay() + 6) % 7) * 6 + Math.floor(r.hour / 4)
      ]++,
  );
  return (
    <div className="dpair">
      {chart(
        "Channel distribution",
        <PieChart>
          <Pie
            data={split}
            dataKey="value"
            innerRadius="53%"
            outerRadius="85%"
            paddingAngle={2}
          />
          {tip}
          <Legend iconType="circle" />
        </PieChart>,
      )}
      {chart(
        "Sales conversion funnel",
        <FunnelChart>
          {tip}
          <Funnel
            data={funnel}
            dataKey="value"
            nameKey="name"
            lastShapeType="rectangle"
          >
            <LabelList position="center" dataKey="name" fill="#fff" />
          </Funnel>
        </FunnelChart>,
        !now[1],
      )}
      {chart(
        "Average first response",
        <BarChart data={speed}>
          {axes}
          <Bar dataKey="Seconds" radius={[6, 6, 0, 0]} maxBarSize={54} />
        </BarChart>,
      )}
      {chart(
        "Revenue trends · INR",
        <AreaChart data={series}>
          {axes}
          <Area
            dataKey="Revenue"
            stroke={palette[0]}
            fill={palette[0]}
            fillOpacity={0.12}
            strokeWidth={2}
          />
        </AreaChart>,
      )}
      <div className="dp">
        <h3>Peak activity · local time</h3>
        {rows.length ? (
          <>
            <div className="dheat">
              <span />
              {["00", "04", "08", "12", "16", "20"].map((v) => (
                <small key={v}>{v}:00</small>
              ))}
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => (
                <div style={{ display: "contents" }} key={d}>
                  <small>{d}</small>
                  {heat.slice(i * 6, i * 6 + 6).map((v, j) => (
                    <button
                      type="button"
                      key={j}
                      title={
                        d +
                        " " +
                        j * 4 +
                        ":00 – " +
                        (j * 4 + 4) +
                        ":00 · " +
                        v +
                        " conversations"
                      }
                      style={{
                        background:
                          "rgba(5,165,118," +
                          (0.07 + (0.89 * v) / Math.max(...heat)) +
                          ")",
                      }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <small>
              Darker cells indicate more conversations per four hours.
            </small>
          </>
        ) : (
          <div className="dz">No conversations in this period</div>
        )}
      </div>
    </div>
  );
}
