import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { AvailableExtension } from '@common/types';

import { ExtensionDetailsDialog, resolveReadmeRelativeUrl } from '../ExtensionDetailsDialog';

import { createMockApi } from '@/__tests__/mocks/api';
import { useApi } from '@/contexts/ApiContext';

vi.mock('@/contexts/ApiContext', () => ({
  useApi: vi.fn(),
}));

const createExtension = (overrides: Partial<AvailableExtension> = {}): AvailableExtension => ({
  id: 'a2ui',
  name: 'A2UI',
  description: 'Test extension',
  version: '1.0.0',
  type: 'folder',
  folder: 'a2ui',
  repositoryUrl: 'https://github.com/magiksoft/aider-desk/tree/main/packages/extensions/extensions/',
  readme: 'a2ui/README.md',
  ...overrides,
});

describe('ExtensionDetailsDialog', () => {
  const mockApi = createMockApi();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useApi).mockReturnValue(mockApi);
  });

  const renderDialog = (extension: AvailableExtension) =>
    render(
      <ExtensionDetailsDialog
        extension={extension}
        isInstalled={false}
        isDisabled={false}
        hasUpdate={false}
        hasConfig={false}
        isInstalling={false}
        isUninstalling={false}
        isUpdating={false}
        onClose={vi.fn()}
      />,
    );

  it('renders inline readmeContent without calling getExtensionReadme', () => {
    renderDialog(createExtension({ readmeContent: '# Local README' }));

    expect(screen.getByText('Local README')).toBeInTheDocument();
    expect(mockApi.getExtensionReadme).not.toHaveBeenCalled();
  });

  it('lazily fetches README when not inline and shows loading then content', async () => {
    let resolveReadme: ((value: string | null) => void) | undefined;
    mockApi.getExtensionReadme.mockReturnValue(
      new Promise<string | null>((resolve) => {
        resolveReadme = resolve;
      }),
    );

    renderDialog(createExtension());

    expect(screen.getByText('settings.extensions.loadingReadme')).toBeInTheDocument();
    expect(mockApi.getExtensionReadme).toHaveBeenCalledWith(
      'a2ui',
      'https://github.com/magiksoft/aider-desk/tree/main/packages/extensions/extensions/',
      '1.0.0',
      'a2ui/README.md',
    );

    resolveReadme?.('# Remote README');

    await waitFor(() => {
      expect(screen.getByText('Remote README')).toBeInTheDocument();
    });
  });

  it('shows localized error message when README fetch fails', async () => {
    mockApi.getExtensionReadme.mockRejectedValue(new Error('offline'));

    renderDialog(createExtension());

    await waitFor(() => {
      expect(screen.getByText('settings.extensions.readmeLoadError')).toBeInTheDocument();
    });
  });

  it('shows noReadme when no README path or content exists', () => {
    renderDialog(createExtension({ readme: undefined, readmeContent: undefined }));

    expect(screen.getByText('settings.extensions.noReadme')).toBeInTheDocument();
    expect(mockApi.getExtensionReadme).not.toHaveBeenCalled();
  });
});

describe('resolveReadmeRelativeUrl', () => {
  const officialRepo = 'https://github.com/magiksoft/aider-desk/tree/main/packages/extensions/extensions/';
  const communityRepo = 'https://github.com/magiksoft/aiderdesk-community-extensions';

  it('resolves relative image and link paths against the README directory', () => {
    expect(resolveReadmeRelativeUrl('./demo.png', officialRepo, 'a2ui/README.md', true)).toBe(
      'https://raw.githubusercontent.com/magiksoft/aider-desk/main/packages/extensions/extensions/a2ui/demo.png',
    );
    expect(resolveReadmeRelativeUrl('docs/guide.md', officialRepo, 'a2ui/README.md', false)).toBe(
      'https://github.com/magiksoft/aider-desk/blob/main/packages/extensions/extensions/a2ui/docs/guide.md',
    );
    expect(resolveReadmeRelativeUrl('icon.png', communityRepo, 'my-ext/README.md', true)).toBe(
      'https://raw.githubusercontent.com/magiksoft/aiderdesk-community-extensions/main/my-ext/icon.png',
    );
  });

  it('preserves external URLs and anchors', () => {
    expect(resolveReadmeRelativeUrl('https://example.com/a.png', officialRepo, 'a2ui/README.md', true)).toBe('https://example.com/a.png');
    expect(resolveReadmeRelativeUrl('#section', officialRepo, 'a2ui/README.md', false)).toBe('#section');
  });
});
