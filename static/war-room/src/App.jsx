import React, { useEffect, useState } from 'react';
import WarRoom from './components/WarRoom';
import IssuePanel from './components/IssuePanel';
import BylineView from './components/BylineView';
import { getContext } from './api';

/** One Custom UI bundle, three surfaces: Jira project page, Jira issue panel, Confluence byline. */
export default function App() {
  const [context, setContext] = useState(null);

  useEffect(() => {
    getContext().then(setContext);
  }, []);

  if (!context) return <div className="panel">Loading…</div>;

  const moduleKey = context.moduleKey || '';
  if (moduleKey === 'suspectlink-spec-byline' || context.extension?.content?.id) return <BylineView />;
  if (moduleKey === 'suspectlink-issue-panel' || context.extension?.issue?.key) return <IssuePanel />;
  return <WarRoom />;
}
