import { DEFAULT_PROJECT_TAB_GROUP_COLOR } from '@common/types';
import { useTranslation } from 'react-i18next';
import { HiPlus, HiOutlineFolderRemove } from 'react-icons/hi';

import { TaskGroupControls } from './useTaskGroups';

import { BaseDialog } from '@/components/common/BaseDialog';
import { GroupDialog } from '@/components/project/GroupDialog';

type Props = {
  controls: TaskGroupControls;
};

export const TaskGroupDialogs = ({ controls }: Props) => {
  const { t } = useTranslation();
  const { dialog, groups, close, saveDetails, move, create } = controls;
  if (!dialog) {
    return null;
  }
  if (dialog.type === 'move') {
    const selected = new Set(dialog.taskIds);
    const canRemove = groups.some((group) => group.taskIds.some((id) => selected.has(id)));
    const handleRemove = () => move(dialog.taskIds, null);
    const buttonClass = 'flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-bg-tertiary disabled:opacity-50';
    return (
      <BaseDialog title={t('taskSidebar.groups.move')} onClose={close} width={360}>
        <button className={buttonClass} onClick={create}>
          <HiPlus className="size-4" /> {t('taskSidebar.groups.create')}
        </button>
        {groups.map((group) => {
          const handleMove = () => move(dialog.taskIds, group.id);
          const current = dialog.taskIds.every((id) => group.taskIds.includes(id));
          return (
            <button key={group.id} className={buttonClass} disabled={current} onClick={handleMove}>
              <span className="mx-0.5 size-3 shrink-0 rounded-sm ring-1 ring-border-default" style={{ backgroundColor: group.color }} />
              {group.name}
            </button>
          );
        })}
        {canRemove && (
          <button className={buttonClass} onClick={handleRemove}>
            <HiOutlineFolderRemove className="size-4" /> {t('projectTabs.groups.remove')}
          </button>
        )}
      </BaseDialog>
    );
  }
  const group = dialog.type === 'edit' ? dialog.group : undefined;
  return (
    <GroupDialog
      title={t(group ? 'taskSidebar.groups.edit' : 'taskSidebar.groups.create')}
      initialName={group?.name ?? ''}
      initialColor={group?.color ?? DEFAULT_PROJECT_TAB_GROUP_COLOR}
      pending={false}
      onSave={saveDetails}
      onCancel={close}
    />
  );
};
