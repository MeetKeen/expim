"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <h1>Что-то пошло не так</h1>
      <section>
        <p>Операция не выполнена. Подробности записаны в журнал сервера.</p>
        <button onClick={reset}>Повторить</button>
      </section>
    </>
  );
}
