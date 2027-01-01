import { forwardRef, useCallback, useMemo } from 'react';
import { Model } from '@common/types';
import { ModelSelectorProps } from '@common/extensions';
import { getProviderModelId } from '@common/agent';
import { extractProviderModel } from '@common/utils';

import { ModelSelector, ModelSelectorRef } from '@/components/ModelSelector';
import { useModelProviders } from '@/contexts/ModelProviderContext';
import { useSaveSettings, useSettingsStore } from '@/stores/settingsStore';

type Props = ModelSelectorProps;

export const ModelSelectorWrapper = forwardRef<ModelSelectorRef, Props>(
  (
    {
      className,
      selectedModelId,
      onChange,
      popupPlacement,
      labelOnNull,
      skipPreferredModelsUpdate,
      usePortal,
      includeEngineOnly = false,
      models: modelsOverride,
      providers: providersOverride,
      preferredModels,
      onPreferredModelsChange,
    },
    ref,
  ) => {
    const catalog = useModelProviders();
    const providers = providersOverride ?? catalog.providers;
    const excludedProviders = useMemo(
      () => new Set(providers.filter((provider) => !includeEngineOnly && provider.engineOnly).map((provider) => provider.id)),
      [includeEngineOnly, providers],
    );
    const models = useMemo(() => {
      const available = modelsOverride ?? catalog.models;
      return excludedProviders.size ? available.filter((model) => !excludedProviders.has(model.providerId)) : available;
    }, [catalog.models, modelsOverride, excludedProviders]);
    const globalPreferredModelIds = useSettingsStore((state) => state.settings?.preferredModels) ?? [];
    const saveSettings = useSaveSettings();
    const preferredModelIds = preferredModels ?? globalPreferredModelIds;
    const visiblePreferredModelIds = useMemo(() => {
      if (modelsOverride === undefined) {
        return excludedProviders.size ? preferredModelIds.filter((id) => !excludedProviders.has(extractProviderModel(id)[0])) : preferredModelIds;
      }
      const modelIds = new Set(models.map(getProviderModelId));
      return preferredModelIds.filter((id) => modelIds.has(id));
    }, [models, modelsOverride, preferredModelIds, excludedProviders]);

    const updatePreferredModels = useCallback(
      (model: string) => {
        if (preferredModels !== undefined) {
          onPreferredModelsChange?.([...new Set([model, ...preferredModels])]);
          return;
        }
        const settings = useSettingsStore.getState().settings;
        if (!settings) {
          return;
        }
        const updatedSettings = {
          ...settings,
          preferredModels: [...new Set([model, ...settings.preferredModels])],
        };
        void saveSettings(updatedSettings);
      },
      [saveSettings, preferredModels, onPreferredModelsChange],
    );

    const removePreferredModel = useCallback(
      (modelId: string) => {
        if (preferredModels !== undefined) {
          onPreferredModelsChange?.(preferredModels.filter((id) => id !== modelId));
          return;
        }
        const settings = useSettingsStore.getState().settings;
        if (!settings) {
          return;
        }
        const updatedSettings = {
          ...settings,
          preferredModels: settings.preferredModels.filter((id) => id !== modelId),
        };
        void saveSettings(updatedSettings);
      },
      [saveSettings, preferredModels, onPreferredModelsChange],
    );

    const handleChange = useCallback(
      (model: Model | null) => {
        if (model === null) {
          onChange(null);
        } else {
          const modelId = getProviderModelId(model);
          if (!skipPreferredModelsUpdate) {
            updatePreferredModels(modelId);
          }
          onChange(model);
        }
      },
      [onChange, updatePreferredModels, skipPreferredModelsUpdate],
    );

    const sortedModels = useMemo(() => {
      const sortedModels: Model[] = [...models];
      sortedModels.sort((model, otherModel) => {
        const modelId = getProviderModelId(model);
        const otherModelId = getProviderModelId(otherModel);
        return modelId.localeCompare(otherModelId);
      });
      return sortedModels;
    }, [models]);

    return (
      <ModelSelector
        ref={ref}
        className={className}
        models={sortedModels}
        selectedModelId={selectedModelId}
        onChange={handleChange}
        preferredModelIds={visiblePreferredModelIds}
        removePreferredModel={preferredModels === undefined || onPreferredModelsChange ? removePreferredModel : undefined}
        providers={providers}
        popupPlacement={popupPlacement}
        labelOnNull={labelOnNull}
        usePortal={usePortal}
      />
    );
  },
);

ModelSelectorWrapper.displayName = 'ModelSelectorWrapper';
