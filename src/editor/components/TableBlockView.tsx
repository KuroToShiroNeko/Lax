import { Trash2 } from 'lucide-react';
import { serializeTableToMarkdown } from '../blockParser';

interface TableBlockViewProps {
  headers: string[];
  rows: string[][];
  onUpdateTableMarkdown: (nextMd: string) => void;
}

export function TableBlockView({
  headers,
  rows,
  onUpdateTableMarkdown,
}: TableBlockViewProps) {
  return (
    <div className="rounded-2xl border border-white/10 overflow-x-auto bg-white/[0.03]">
      <table className="w-full text-xs text-left border-collapse">
        <thead>
          <tr className="border-b border-white/10 bg-white/5">
            {headers.map((h, cIdx) => (
              <th key={cIdx} className="p-2 font-semibold">
                <input
                  type="text"
                  value={h}
                  aria-label={`Header ${cIdx + 1}`}
                  onChange={(e) => {
                    const nextHeaders = [...headers];
                    nextHeaders[cIdx] = e.target.value;
                    onUpdateTableMarkdown(
                      serializeTableToMarkdown(nextHeaders, rows),
                    );
                  }}
                  className="w-full bg-transparent text-white focus:outline-none"
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rIdx) => (
            <tr
              key={rIdx}
              className="border-b border-white/5 last:border-none"
            >
              {headers.map((_, cIdx) => (
                <td key={cIdx} className="p-2">
                  <input
                    type="text"
                    value={row[cIdx] ?? ''}
                    aria-label={`Row ${rIdx + 1} Col ${cIdx + 1}`}
                    onChange={(e) => {
                      const nextRows = rows.map((r) => [...r]);
                      nextRows[rIdx][cIdx] = e.target.value;
                      onUpdateTableMarkdown(
                        serializeTableToMarkdown(headers, nextRows),
                      );
                    }}
                    className="w-full bg-transparent text-zinc-200 focus:outline-none"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-2 px-2.5 py-1.5 border-t border-white/10 text-[10px] text-zinc-400">
        <button
          type="button"
          onClick={() =>
            onUpdateTableMarkdown(
              serializeTableToMarkdown(headers, [
                ...rows,
                headers.map(() => ''),
              ]),
            )
          }
          className="hover:text-white"
        >
          + Row
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateTableMarkdown(
              serializeTableToMarkdown(
                [...headers, `Col ${headers.length + 1}`],
                rows.map((r) => [...r, '']),
              ),
            )
          }
          className="hover:text-white"
        >
          + Col
        </button>
        {rows.length > 1 && (
          <button
            type="button"
            onClick={() =>
              onUpdateTableMarkdown(
                serializeTableToMarkdown(headers, rows.slice(0, -1)),
              )
            }
            className="hover:text-red-300 inline-flex items-center gap-0.5"
          >
            <Trash2 className="w-2.5 h-2.5" />
            Row
          </button>
        )}
      </div>
    </div>
  );
}
