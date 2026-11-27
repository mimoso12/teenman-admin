"use client";
import type { Metrics } from "@/lib/types";
import { formatNumber } from "./ui";
export default function GrowthChart({ metrics }: { metrics: Metrics }) {
  const max = Math.max(1, ...metrics.growth.flatMap((d) => [d.users, d.posts]));
  const totalUsers = metrics.growth.reduce((sum, d) => sum + d.users, 0);
  const totalPosts = metrics.growth.reduce((sum, d) => sum + d.posts, 0);
  return (
    <section className="panel growth-panel border border-zinc-800">
      <div className="section-heading">
        <div>
          <p className="eyebrow">CRESCIMENTO DA COMUNIDADE</p>
          <h2>Os últimos 7 dias</h2>
          <p className="muted">
            {formatNumber(totalUsers)} cadastros e {formatNumber(totalPosts)}{" "}
            publicações no período, incluindo hoje.
          </p>
        </div>
        <div className="legend">
          <span>
            <i className="users-key" />
            Cadastros
          </span>
          <span>
            <i className="posts-key" />
            Posts
          </span>
        </div>
      </div>
      <div
        className="chart"
        role="img"
        aria-label="Gráfico de barras com cadastros e posts diários. Valores detalhados na tabela abaixo."
      >
        <div className="chart-grid">
          <span>{formatNumber(max)}</span>
          <span>{formatNumber(Math.round(max / 2))}</span>
          <span>0</span>
        </div>
        <div className="chart-days">
          {metrics.growth.map((d) => (
            <div className="chart-day" key={d.day}>
              <div className="bar-pair">
                <div className="bar-column">
                  <span>{formatNumber(d.users)}</span>
                  <div
                    className="bar users-bar"
                    style={{
                      height: `${(d.users / max) * 170}px`,
                      minHeight: d.users ? 3 : 0,
                    }}
                  />
                </div>
                <div className="bar-column">
                  <span>{formatNumber(d.posts)}</span>
                  <div
                    className="bar posts-bar"
                    style={{
                      height: `${(d.posts / max) * 170}px`,
                      minHeight: d.posts ? 3 : 0,
                    }}
                  />
                </div>
              </div>
              <span className="day-label">
                {d.day.slice(8)}/{d.day.slice(5, 7)}
              </span>
            </div>
          ))}
        </div>
      </div>
      <details className="chart-data">
        <summary>Ver dados do gráfico</summary>
        <table>
          <caption>Contagens diárias · horário de Brasília</caption>
          <thead>
            <tr>
              <th>Dia</th>
              <th>Cadastros</th>
              <th>Posts</th>
            </tr>
          </thead>
          <tbody>
            {metrics.growth.map((d) => (
              <tr key={d.day}>
                <td>{d.day.split("-").reverse().join("/")}</td>
                <td>{d.users}</td>
                <td>{d.posts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <div className="panel-footer">
        <span>FUSO: AMERICA/SAO_PAULO</span>
        <span>Contagens reais do Supabase</span>
      </div>
    </section>
  );
}
