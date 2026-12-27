import { z } from 'zod';
import { ApplicationAPI } from '@common/api';
import { TerminalSession } from '@common/types';

import { getPinnedSessionKey, getProjectKey, getSessionKey, TerminalTab, useTerminalStore } from './terminalStore';

const layoutSchema = z.object({
  tabs: z.array(z.object({ id: z.string(), ptyId: z.string(), name: z.string().optional(), number: z.number(), order: z.number() })),
  active: z.array(z.tuple([z.string(), z.string().nullable()])),
  visible: z.array(z.tuple([z.string(), z.boolean()])),
});

const loadLayout = (key: string) => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? layoutSchema.parse(JSON.parse(stored)) : undefined;
  } catch {
    return undefined;
  }
};

const projectEntries = <T>(map: Map<string, T>, baseDir: string) => Array.from(map).filter(([key]) => getProjectKey(key) === baseDir);

const watchLayout = (baseDir: string, key: string, restored: boolean) => {
  let previous = restored ? undefined : '';
  const save = () => {
    const { tabsMap, activeTabMap, visibleMap } = useTerminalStore.getState();
    const tabs = projectEntries(tabsMap, baseDir)
      .flatMap(([, tabs]) => tabs)
      .filter((tab) => tab.ptyId);
    const layout = tabs.length ? JSON.stringify({ tabs, active: projectEntries(activeTabMap, baseDir), visible: projectEntries(visibleMap, baseDir) }) : '';
    if (layout === previous) {
      return;
    }
    previous = layout;
    try {
      if (layout) {
        localStorage.setItem(key, layout);
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // Terminals still work when local storage is unavailable.
    }
  };
  save();
  return useTerminalStore.subscribe(save);
};

const restoreLayout = (baseDir: string, sessions: TerminalSession[], layout: z.infer<typeof layoutSchema> | undefined) => {
  const pinnedKey = getPinnedSessionKey(baseDir);
  const saved = new Map(layout?.tabs.map((tab) => [tab.ptyId, tab]));
  const tabs = new Map<string, TerminalTab[]>();
  const active = new Map<string, string>();
  const visible = new Map<string, boolean>();
  let number = 0;
  let order = 0;
  for (const { id } of sessions) {
    number = Math.max(number, saved.get(id)?.number ?? 0);
    order = Math.max(order, saved.get(id)?.order ?? 0);
  }
  for (const { id, taskId, pinned } of sessions) {
    const sessionKey = pinned ? pinnedKey : getSessionKey(baseDir, taskId);
    const tab = saved.get(id) ?? { id, ptyId: id, number: ++number, order: ++order };
    tabs.set(sessionKey, [...(tabs.get(sessionKey) ?? []), { ...tab, pinned }]);
    if (!pinned) {
      visible.set(sessionKey, true);
    }
  }
  const pinnedTabs = tabs.get(pinnedKey);
  for (const [key, tabId] of layout?.active ?? []) {
    if (getProjectKey(key) === baseDir && tabId && (tabs.get(key)?.some((tab) => tab.id === tabId) || pinnedTabs?.some((tab) => tab.id === tabId))) {
      active.set(key, tabId);
    }
  }
  for (const [key, value] of layout?.visible ?? []) {
    if (getProjectKey(key) === baseDir && (tabs.has(key) || pinnedTabs)) {
      visible.set(key, value);
    }
  }
  useTerminalStore.setState((state) => ({
    tabsMap: new Map([...state.tabsMap, ...tabs]),
    activeTabMap: new Map([...state.activeTabMap, ...active]),
    visibleMap: new Map([...state.visibleMap, ...visible]),
  }));
};

const withoutProject = <T>(map: Map<string, T>, baseDir: string) => new Map(Array.from(map).filter(([key]) => getProjectKey(key) !== baseDir));

export const connectProjectTerminals = (api: ApplicationAPI, baseDir: string) => {
  if (!api.isTerminalSupported()) {
    return;
  }
  const key = `terminal-layout-${baseDir}`;
  let cancelled = false;
  let unsubscribe: (() => void) | undefined;
  useTerminalStore.setState((state) => ({ restoringProjects: new Set(state.restoringProjects).add(baseDir) }));
  const finish = () => {
    const restoringProjects = new Set(useTerminalStore.getState().restoringProjects);
    if (restoringProjects.delete(baseDir)) {
      useTerminalStore.setState({ restoringProjects });
    }
  };
  const connect = async () => {
    let restored = false;
    try {
      const sessions = await api.getTerminalsForProject(baseDir);
      if (cancelled) {
        return;
      }
      restoreLayout(baseDir, sessions, loadLayout(key));
      restored = true;
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to restore terminals:', error);
    }
    if (!cancelled) {
      finish();
      unsubscribe = watchLayout(baseDir, key, restored);
    }
  };
  void connect();
  return () => {
    cancelled = true;
    unsubscribe?.();
    finish();
    useTerminalStore.setState((state) => ({
      tabsMap: withoutProject(state.tabsMap, baseDir),
      activeTabMap: withoutProject(state.activeTabMap, baseDir),
      visibleMap: withoutProject(state.visibleMap, baseDir),
    }));
  };
};
