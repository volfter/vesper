// Root HTML for the web build.
// Web-only: this component runs in Node.js during static rendering and never
// in the browser, so it cannot touch DOM or browser APIs.

import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function Root({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();

  return (
    /** The UI ships in Russian only, so pin the document language and opt out of machine translation. */
    <html {...htmlAttributes} lang="ru" translate="no" className="notranslate">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        {/* Google Translate honours this tag in Chrome, Safari and in-app browsers. */}
        <meta name="google" content="notranslate" />

        {/*
          Disable body scrolling on web. This makes ScrollView components work closer to how they do on native.
          However, body scrolling is often nice to have for mobile web. If you want to enable it, remove this line.
        */}
        <ScrollViewStyleReset />

        {/* Native-feeling web chrome: no accidental selection or iOS callouts,
            while inputs and RN Web `selectable` text remain copyable. */}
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

        {/* Native-like chrome: no system scrollbars over the dark glass UI. */}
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
