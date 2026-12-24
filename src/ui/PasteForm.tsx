import { useState } from "react";

/** CSV のテキストを貼り付けて分析する (スマートフォンでは、公式サイトから CSV をコピーしかできないため) */
export function PasteForm({ onSubmit }: { onSubmit: (text: string) => void }) {
  const [text, setText] = useState("");
  const trimmed = text.trim();

  return (
    <form
      className="panel paste"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(trimmed);
      }}
    >
      <label htmlFor="csv-text">
        <strong>DP</strong> のスコアデータをコピーして、ここに貼り付けてください。
      </label>
      {/* autoComplete="off" は、再読み込みのときにブラウザが内容を復元しないようにするため */}
      <textarea
        id="csv-text"
        rows={4}
        wrap="off"
        placeholder="バージョン,タイトル,アーティスト,…"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="button" disabled={trimmed === ""}>
        分析する
      </button>
    </form>
  );
}
