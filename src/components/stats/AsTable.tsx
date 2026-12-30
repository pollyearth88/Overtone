/** A chart's exact values, one tap away. */
export function AsTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: readonly string[];
  rows: readonly (readonly string[])[];
}) {
  return (
    <details className="mt-1">
      <summary className="text-muted flex min-h-11 w-fit cursor-pointer items-center text-sm underline underline-offset-4">
        Show as table
      </summary>
      <table className="w-full text-left text-sm">
        <caption className="text-muted pb-2 text-left text-xs">{caption}</caption>
        <thead>
          <tr>
            {head.map((title) => (
              <th
                key={title}
                scope="col"
                className="border-border border-b py-1.5 pr-3 text-xs font-medium"
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...rest]) => (
            <tr key={first}>
              <th scope="row" className="border-border border-b py-1.5 pr-3 font-normal">
                {first}
              </th>
              {rest.map((cell, index) => (
                <td
                  key={head[index + 1]}
                  className="border-border border-b py-1.5 pr-3 font-mono text-xs tabular-nums"
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
