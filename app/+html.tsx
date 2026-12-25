// Корневой HTML для веб-сборки.
// Только для веба: этот компонент выполняется в Node.js при статическом рендере и никогда
// не попадает в браузер, поэтому ему недоступны DOM и браузерные API.

import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();

  return (
    /** Интерфейс есть только на русском, поэтому фиксируем язык документа и запрещаем машинный перевод. */
    <html {...htmlAttributes} lang="ru" translate="no" className="notranslate">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        {/* Google Translate уважает этот тег в Chrome, Safari и встроенных браузерах. */}
        <meta name="google" content="notranslate" />

        {/*
          Отключаем прокрутку body на вебе. Так ScrollView ведёт себя ближе к нативному поведению.
          Но для мобильного веба прокрутка страницы часто бывает удобна. Если она нужна — удалите эту строку.
        */}
        <ScrollViewStyleReset />

        {/* Веб-оболочка как в нативном приложении: случайно не выделить текст и не вызвать системное меню iOS,
            при этом поля ввода и `selectable`-текст RN Web по-прежнему можно копировать. */}
        <style id="vesper-selection">
          {`
            html,
            body,
            #root {
              user-select: none;
              -webkit-user-select: none;
              -webkit-touch-callout: none;
            }
            input,
            textarea,
            [contenteditable="true"] {
              user-select: text;
              -webkit-user-select: text;
            }
          `}
        </style>

        {/* Как в нативе: системные полосы прокрутки скрыты поверх тёмного стеклянного интерфейса. */}
        <style id="vesper-scrollbars">
          {`
            * {
              scrollbar-width: none;
              -ms-overflow-style: none;
            }
            *::-webkit-scrollbar {
              display: none;
              width: 0;
              height: 0;
            }
          `}
        </style>

        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
