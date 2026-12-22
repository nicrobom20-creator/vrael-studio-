"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="loader">
      <h1>Не удалось открыть страницу</h1>
      <p>Если устройство не поддерживает 3D, материалы доступны в атласе.</p>
      <a className="btn atlasLink" href="/atlas/">Читать атлас без 3D →</a>
      <button className="btn" onClick={reset}>Повторить попытку</button>
    </main>
  );
}
