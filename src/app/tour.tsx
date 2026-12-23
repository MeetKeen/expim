"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { saveCookie, TOUR_COOKIE } from "../lib/prefs";

const STEPS = [
  { path: "/", target: null, title: "Добро пожаловать в EXPIM", text: "За минуту покажем, где посмотреть прибыль, расходы и остатки и как добавить операцию." },
  { path: "/", target: "period", title: "Период", text: "Выберите даты, и все показатели пересчитаются. «Весь период» возвращает всю историю." },
  { path: "/", target: "tiles", title: "Главные показатели", text: "Нажмите на любую сумму: ниже откроются операции, из которых она сложена, вплоть до партий FIFO." },
  { path: "/", target: "products", title: "Что приносит прибыль", text: "Товары отсортированы по прибыли. Ниже те же цифры по площадкам." },
  { path: "/", target: "expenses", title: "Где самые большие расходы", text: "Комиссия, логистика и реклама по убыванию." },
  { path: "/operations", target: "add", title: "Новая операция", text: "Добавьте поступление или продажу: себестоимость и прибыль пересчитаются сами." },
  { path: "/operations", target: "sync", title: "Данные маркетплейсов", text: "Кнопка загружает продажи Ozon и Wildberries. Повторная загрузка не создаёт дублей." },
  { path: "/stock", target: "stock", title: "Деньги в товаре", text: "Здесь видно, из каких партий состоит остаток и сколько он стоит." },
  { path: "/stock", target: "settings", title: "Настройте под себя", text: "Тема, цвет, плотность таблиц и набор блоков. Путеводитель всегда можно открыть кнопкой «Как пользоваться»." },
];

export function Tour({ autoStart }: { autoStart: boolean }) {
  const [index, setIndex] = useState<number | null>(autoStart ? 0 : null);
  const pathname = usePathname();
  const router = useRouter();
  const step = index === null ? null : STEPS[index];

  useEffect(() => {
    if (!step?.target || pathname !== step.path) return;
    const element = document.querySelector(`[data-tour="${step.target}"]`);
    element?.classList.add("tour-target");
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
    return () => element?.classList.remove("tour-target");
  }, [step, pathname]);

  const go = (next: number) => {
    setIndex(next);
    if (STEPS[next].path !== pathname) router.push(STEPS[next].path);
  };
  const close = () => {
    setIndex(null);
    saveCookie(TOUR_COOKIE, "done");
  };

  return (
    <>
      <button type="button" className="button-secondary" onClick={() => go(0)}>Как пользоваться</button>
      {step && index !== null && (
        <div className="tour" role="dialog" aria-labelledby="tour-title" onKeyDown={(e) => e.key === "Escape" && close()}>
          <div aria-live="polite">
            <p className="muted">Шаг {index + 1} из {STEPS.length}</p>
            <h2 id="tour-title">{step.title}</h2>
            <p>{step.text}</p>
          </div>
          <div className="tour-actions">
            <button type="button" className="link" onClick={close}>Пропустить</button>
            {index > 0 && <button type="button" className="button-secondary" onClick={() => go(index - 1)}>Назад</button>}
            {index < STEPS.length - 1
              ? <button type="button" onClick={() => go(index + 1)}>Далее</button>
              : <button type="button" onClick={close}>Готово</button>}
          </div>
        </div>
      )}
    </>
  );
}
