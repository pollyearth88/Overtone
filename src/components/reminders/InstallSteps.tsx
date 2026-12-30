/** iPhone and iPad only allow notifications from an app on the Home Screen. */
export function InstallSteps() {
  return (
    <div className="mt-3 text-sm">
      <p>On iPhone and iPad, add Overtone to your Home Screen first:</p>
      <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5">
        <li>Open this page in Safari and tap the Share button.</li>
        <li>Choose “Add to Home Screen”.</li>
        <li>Open Overtone from its new icon, then come back to Settings.</li>
      </ol>
    </div>
  );
}
