import Breadcrumbs from '../../components/Breadcrumbs';
import ExplainButton from '../../components/ExplainButton';

/**
 * The head of every Settings page since UI test batch 74 (December 13, 2026;
 * Lewis picked option B v2: a short menu, one page per setting, every
 * explanation behind an info icon). Breadcrumb back to the menu, the title,
 * and at most one info icon beside it. No paragraph goes under the title.
 */
export default function SettingsHead({ title, explainTitle, children }) {
  return (
    <>
      <Breadcrumbs trail={[{ label: 'Settings', href: '/settings' }, { label: title }]} />
      <div className="edfl-explain-h edfl-explain-host set-head">
        <h1>{title}</h1>
        {children ? (
          <ExplainButton label={'About ' + title.toLowerCase()} title={explainTitle || title}>
            {children}
          </ExplainButton>
        ) : null}
      </div>
    </>
  );
}
