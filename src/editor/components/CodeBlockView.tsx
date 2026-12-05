import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  SUPPORTED_CODE_LANGUAGES,
  tokenizeCodeLine,
} from '../syntaxHighlight';

interface CodeBlockViewProps {
  language: string;
  code: string;
  onChangeLanguage: (nextLang: string) => void;
  onEditBlock: () => void;
}

export function CodeBlockView({
  language,
  code,
  onChangeLanguage,
  onEditBlock,
}: CodeBlockViewProps) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="rounded-2xl bg-zinc-950 border border-white/10 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-white/5">
        <select
          value={language}
          aria-label="Code language"
          onChange={(e) => onChangeLanguage(e.target.value)}
          className="bg-transparent text-[11px] text-zinc-300 focus:outline-none"
        >
          {SUPPORTED_CODE_LANGUAGES.map((lang) => (
            <option key={lang} value={lang} className="bg-zinc-900">
              {lang}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre
        onClick={onEditBlock}
        className="p-3 overflow-x-auto text-xs font-mono leading-relaxed cursor-text"
      >
        {code.split('\n').map((line, lIdx) => (
          <div key={lIdx}>
            {tokenizeCodeLine(line).map((tok, tIdx) => {
              const color =
                tok.type === 'keyword'
                  ? 'text-[#A78BFA]'
                  : tok.type === 'string'
                    ? 'text-emerald-300'
                    : tok.type === 'comment'
                      ? 'text-zinc-500 italic'
                      : tok.type === 'number'
                        ? 'text-[#FF8C69]'
                        : 'text-zinc-200';
              return (
                <span key={tIdx} className={color}>
                  {tok.value}
                </span>
              );
            })}
          </div>
        ))}
      </pre>
    </div>
  );
}
