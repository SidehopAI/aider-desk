import { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { useTranslation } from 'react-i18next';
import { CgSpinner } from 'react-icons/cg';
import { FaCog, FaDownload } from 'react-icons/fa';

import type { Components } from 'react-markdown';
import type { AvailableExtension, InstalledExtension } from '@common/types';

import { useApi } from '@/contexts/ApiContext';
import { ExtensionSource } from '@/utils/extension-source';
import { BaseDialog } from '@/components/common/BaseDialog';
import { Button } from '@/components/common/Button';
import { Toggle } from '@/components/common/Toggle';
import { SourceBadge } from '@/components/settings/SourceBadge';
import { MARKDOWN_COMPONENTS, REMARK_PLUGINS, REHYPE_PLUGINS } from '@/components/message/utils';

const getDetailsData = (extension: InstalledExtension | AvailableExtension) => {
  const isLoaded = 'metadata' in extension;
  return {
    name: isLoaded ? extension.metadata.name : extension.name,
    version: isLoaded ? extension.metadata.version : extension.version,
    author: isLoaded ? extension.metadata.author : extension.author,
    iconUrl: isLoaded ? extension.metadata.iconUrl : extension.iconUrl,
    installCount: isLoaded ? undefined : extension.installCount,
    readmeContent: extension.readmeContent,
    repositoryUrl: isLoaded ? undefined : extension.repositoryUrl,
    readmePath: isLoaded ? undefined : extension.readme,
  };
};

const EXTERNAL_SCHEME_PATTERN = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|#|\/\/)/;

export const resolveReadmeRelativeUrl = (
  url: string | undefined,
  repositoryUrl: string | undefined,
  readmePath: string | undefined,
  isImage: boolean,
): string | undefined => {
  if (!url || EXTERNAL_SCHEME_PATTERN.test(url) || !repositoryUrl || !readmePath) {
    return url;
  }

  try {
    const parsedRepo = new URL(repositoryUrl);
    if (parsedRepo.protocol !== 'https:' || parsedRepo.hostname !== 'github.com') {
      return url;
    }

    const parts = parsedRepo.pathname.split('/').filter(Boolean);
    if (parts.length < 2) {
      return url;
    }

    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/, '');
    const branch = parts.length >= 4 && parts[2] === 'tree' ? parts[3] : 'main';
    const subPath = parts.length >= 4 && parts[2] === 'tree' ? parts.slice(4) : [];

    const readmeSegments = readmePath.split('/').filter(Boolean);
    const readmeDirSegments = readmeSegments.slice(0, -1);
    const dirPath = [...subPath, ...readmeDirSegments].join('/');
    const prefix = isImage ? `https://raw.githubusercontent.com/${owner}/${repo}/${branch}` : `https://github.com/${owner}/${repo}/blob/${branch}`;
    const baseUrl = dirPath ? `${prefix}/${dirPath}/` : `${prefix}/`;

    return new URL(url, baseUrl).toString();
  } catch {
    return url;
  }
};

type Props = {
  extension: InstalledExtension | AvailableExtension;
  repositoryUrl?: string;
  readmePath?: string;
  source?: ExtensionSource;
  repoLabel?: string;
  isInstalled: boolean;
  isDisabled: boolean;
  hasUpdate: boolean;
  hasConfig: boolean;
  isInstalling: boolean;
  isUninstalling: boolean;
  isUpdating: boolean;
  onClose: () => void;
  onInstall?: () => void;
  onUninstall?: () => void;
  onUpdate?: () => void;
  onToggle?: () => void;
  onOpenSettings?: () => void;
};

export const ExtensionDetailsDialog = ({
  extension,
  repositoryUrl,
  readmePath,
  source,
  repoLabel,
  isInstalled,
  isDisabled,
  hasUpdate,
  hasConfig,
  isInstalling,
  isUninstalling,
  isUpdating,
  onClose,
  onInstall,
  onUninstall,
  onUpdate,
  onToggle,
  onOpenSettings,
}: Props) => {
  const { t } = useTranslation();
  const api = useApi();
  const data = getDetailsData(extension);

  const effectiveRepositoryUrl = repositoryUrl ?? data.repositoryUrl;
  const effectiveReadmePath = readmePath ?? data.readmePath;
  const inlineReadme = data.readmeContent && data.readmeContent.trim().length > 0 ? data.readmeContent : null;
  const shouldFetchReadme = !inlineReadme && Boolean(effectiveRepositoryUrl && effectiveReadmePath);
  const requestKey = shouldFetchReadme ? `${extension.id}|${effectiveRepositoryUrl}|${data.version}|${effectiveReadmePath}` : null;

  const [readmeState, setReadmeState] = useState<{ key: string; content: string | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!shouldFetchReadme || !requestKey || !effectiveRepositoryUrl || !effectiveReadmePath) {
      return;
    }

    let cancelled = false;

    const loadReadme = async () => {
      try {
        const content = await api.getExtensionReadme(extension.id, effectiveRepositoryUrl, data.version, effectiveReadmePath);
        if (!cancelled) {
          setReadmeState({ key: requestKey, content, error: false });
        }
      } catch {
        if (!cancelled) {
          setReadmeState({ key: requestKey, content: null, error: true });
        }
      }
    };

    void loadReadme();

    return () => {
      cancelled = true;
    };
  }, [api, data.version, effectiveReadmePath, effectiveRepositoryUrl, extension.id, requestKey, shouldFetchReadme]);

  const currentFetchState = requestKey && readmeState?.key === requestKey ? readmeState : null;
  const isLoadingReadme = shouldFetchReadme && !currentFetchState;
  const readmeError = currentFetchState?.error ?? false;
  const readmeContent = inlineReadme ?? currentFetchState?.content ?? null;
  const hasReadme = readmeContent !== null && readmeContent.trim().length > 0;

  const markdownComponents = useMemo<Components>(
    () => ({
      ...MARKDOWN_COMPONENTS,
      a: ({ href, children, ...props }) => (
        <a {...props} href={resolveReadmeRelativeUrl(href, effectiveRepositoryUrl, effectiveReadmePath, false)} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      ),
      img: ({ src, alt, ...props }) => <img {...props} src={resolveReadmeRelativeUrl(src, effectiveRepositoryUrl, effectiveReadmePath, true)} alt={alt} />,
    }),
    [effectiveReadmePath, effectiveRepositoryUrl],
  );

  const footer = (
    <div className="flex items-center justify-between w-full gap-3">
      <div className="flex items-center gap-3">
        {isInstalled && (
          <Toggle checked={!isDisabled} onChange={() => onToggle?.()} label={t('settings.extensions.enabled')} aria-label={t('settings.extensions.enabled')} />
        )}
        {isInstalled && hasConfig && onOpenSettings && (
          <Button onClick={onOpenSettings} variant="text" size="sm">
            <FaCog className="mr-1.5 w-3 h-3" />
            {t('settings.extensions.openSettings')}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-3">
        {isInstalled && (
          <>
            <Button onClick={onUninstall} disabled={isUninstalling} variant="text" size="sm" color="danger">
              {isUninstalling ? t('settings.extensions.uninstalling') : t('settings.extensions.uninstall')}
            </Button>
            {hasUpdate && onUpdate && (
              <Button onClick={onUpdate} disabled={isUpdating} variant="text" size="sm">
                {isUpdating ? <CgSpinner className="mr-1.5 w-3 h-3 animate-spin" /> : <FaDownload className="mr-1.5 w-3 h-3" />}
                {isUpdating ? t('settings.extensions.updating') : t('settings.extensions.update')}
              </Button>
            )}
          </>
        )}
        {!isInstalled && onInstall && (
          <Button onClick={onInstall} disabled={isInstalling} variant="contained" size="sm">
            <FaDownload className="mr-1.5 w-3 h-3" />
            {isInstalling ? t('settings.extensions.installing') : t('settings.extensions.install')}
          </Button>
        )}
        <Button onClick={onClose} variant="contained" color="primary" size="sm">
          {t('common.close')}
        </Button>
      </div>
    </div>
  );

  const renderReadmeBody = () => {
    if (isLoadingReadme) {
      return (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-text-muted">
          <CgSpinner className="w-4 h-4 animate-spin" />
          <span>{t('settings.extensions.loadingReadme')}</span>
        </div>
      );
    }

    if (readmeError) {
      return <p className="text-xs text-text-muted py-4 text-center">{t('settings.extensions.readmeLoadError')}</p>;
    }

    if (hasReadme) {
      return (
        <div className="text-4xs text-text-primary max-w-none max-h-[50vh] overflow-y-auto bg-bg-primary-light rounded-md p-4 scrollbar-thin scrollbar-track-bg-secondary scrollbar-thumb-bg-tertiary hover:scrollbar-thumb-bg-fourth">
          <ReactMarkdown remarkPlugins={REMARK_PLUGINS} rehypePlugins={REHYPE_PLUGINS} components={markdownComponents}>
            {readmeContent}
          </ReactMarkdown>
        </div>
      );
    }

    return <p className="text-xs text-text-muted py-4 text-center">{t('settings.extensions.noReadme')}</p>;
  };

  return (
    <BaseDialog title={data.name} onClose={onClose} width={880} footer={footer} contentClass="p-0">
      <div className="p-6 space-y-4">
        {/* Header */}
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-xl flex items-center justify-center text-text-primary font-bold text-xl flex-shrink-0 bg-bg-primary-light-strong overflow-hidden">
            {data.iconUrl ? <img src={data.iconUrl} alt={data.name} className="w-full h-full object-cover" /> : data.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-text-primary">{data.name}</h3>
            <div className="flex items-center gap-2 flex-wrap mt-1.5">
              {source && <SourceBadge source={source} repoLabel={source === ExtensionSource.Custom ? repoLabel : undefined} />}
              <span className="text-3xs px-2 py-0.5 rounded bg-bg-tertiary text-text-tertiary font-medium">{`v${data.version}`}</span>
              {data.installCount !== undefined && (
                <span className="text-3xs px-2 py-0.5 rounded bg-bg-tertiary text-text-tertiary font-medium inline-flex items-center gap-1">
                  <FaDownload className="w-2 h-2" />
                  {data.installCount.toLocaleString()}
                </span>
              )}
            </div>
            {data.author && (
              <p className="text-3xs text-text-muted mt-2">
                {t('settings.extensions.by')} {data.author}
              </p>
            )}
          </div>
        </div>

        {/* README */}
        {renderReadmeBody()}
      </div>
    </BaseDialog>
  );
};
