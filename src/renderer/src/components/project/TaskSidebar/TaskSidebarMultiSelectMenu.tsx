import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HiOutlineTrash } from 'react-icons/hi';
import { FaEllipsisVertical } from 'react-icons/fa6';
import { BiArchive, BiArchiveIn } from 'react-icons/bi';
import { RiFlag2Line, RiFolderTransferLine } from 'react-icons/ri';
import { MdChevronRight } from 'react-icons/md';
import { createPortal } from 'react-dom';
import { isManuallySelectableTaskState } from '@common/task-states';
import { TaskStateDefinition } from '@common/types';
import { clsx } from 'clsx';

import { getTaskStateLabel } from '@/components/common/TaskStateChip';

type Props = {
  hasArchived: boolean;
  definitions: TaskStateDefinition[];
  onMoveToGroup?: () => void;
  onDelete: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onStateChange: (state: string) => void;
  isOpen: boolean;
  onToggle: () => void;
  menuRef: React.RefObject<HTMLDivElement | null>;
  buttonRef: React.RefObject<HTMLDivElement | null>;
  submenuRef: React.RefObject<HTMLDivElement | null>;
};

export const TaskSidebarMultiSelectMenu = ({
  hasArchived,
  definitions,
  onMoveToGroup,
  onDelete,
  onArchive,
  onUnarchive,
  onStateChange,
  isOpen,
  onToggle,
  menuRef,
  buttonRef,
  submenuRef,
}: Props) => {
  const { t } = useTranslation();
  const [isStateSubmenuOpen, setIsStateSubmenuOpen] = useState<boolean>(false);
  const [submenuPosition, setSubmenuPosition] = useState<{ top: number; left: number } | null>(null);
  const stateSubmenuItemRef = useRef<HTMLLIElement>(null);

  useLayoutEffect(() => {
    if (!isStateSubmenuOpen) {
      return;
    }

    const updatePosition = () => {
      if (!stateSubmenuItemRef.current) {
        return;
      }
      const rect = stateSubmenuItemRef.current.getBoundingClientRect();
      setSubmenuPosition({
        top: rect.top,
        left: rect.right + 4,
      });
    };

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isStateSubmenuOpen]);

  return (
    <div className="relative flex items-center">
      <div ref={buttonRef}>
        <button
          aria-label={t('taskSidebar.multiselectMode')}
          className="p-1.5 rounded-md hover:bg-bg-tertiary transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            if (!isOpen) {
              setIsStateSubmenuOpen(false);
            }
            onToggle();
          }}
        >
          <FaEllipsisVertical className="w-4 h-4 text-text-primary" />
        </button>
      </div>
      {isOpen && (
        <div ref={menuRef} className="absolute right-0 top-full mt-1 w-[170px] bg-bg-secondary-light border border-border-default-dark rounded shadow-lg z-10">
          <ul>
            <li
              className="flex items-center gap-2 px-2 py-1 text-2xs text-text-primary hover:bg-bg-tertiary cursor-pointer transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <HiOutlineTrash className="w-4 h-4 text-error" />
              <span className="whitespace-nowrap">{t('taskSidebar.deleteSelected')}</span>
            </li>
            <li
              ref={stateSubmenuItemRef}
              className="flex items-center gap-2 px-2 py-1 text-2xs text-text-primary hover:bg-bg-tertiary cursor-pointer transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                setIsStateSubmenuOpen(!isStateSubmenuOpen);
              }}
            >
              <RiFlag2Line className="w-4 h-4" />
              <span className="whitespace-nowrap flex-1">{t('taskSidebar.changeState')}</span>
              <MdChevronRight className={clsx('w-3.5 h-3.5 text-text-muted', isStateSubmenuOpen && 'rotate-90')} />
            </li>
            {onMoveToGroup && (
              <li
                className="flex items-center gap-2 px-2 py-1 text-2xs text-text-primary hover:bg-bg-tertiary cursor-pointer transition-colors"
                onClick={onMoveToGroup}
              >
                <RiFolderTransferLine className="w-4 h-4" />
                <span>{t('taskSidebar.groups.move')}</span>
              </li>
            )}
            {!hasArchived ? (
              <li
                className="flex items-center gap-2 px-2 py-1 text-2xs text-text-primary hover:bg-bg-tertiary cursor-pointer transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  onArchive();
                }}
              >
                <BiArchive className="w-4 h-4" />
                <span className="whitespace-nowrap">{t('taskSidebar.archiveSelected')}</span>
              </li>
            ) : (
              <li
                className="flex items-center gap-2 px-2 py-1 text-2xs text-text-primary hover:bg-bg-tertiary cursor-pointer transition-colors"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnarchive();
                }}
              >
                <BiArchiveIn className="w-4 h-4" />
                <span className="whitespace-nowrap">{t('taskSidebar.unarchiveSelected')}</span>
              </li>
            )}
          </ul>
        </div>
      )}
      {isOpen &&
        isStateSubmenuOpen &&
        submenuPosition &&
        createPortal(
          <div
            ref={submenuRef}
            style={{
              position: 'fixed',
              top: `${submenuPosition.top}px`,
              left: `${submenuPosition.left}px`,
            }}
            className="w-[180px] bg-bg-secondary-light border border-border-default-dark rounded shadow-lg z-[9999]"
          >
            <ul className="py-1">
              {definitions.filter(isManuallySelectableTaskState).map(({ id: state, color }) => (
                <li
                  key={state}
                  style={{ color }}
                  className="flex items-center gap-2 px-2 py-1 text-2xs text-text-primary hover:bg-bg-tertiary cursor-pointer transition-colors"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStateChange(state);
                    setIsStateSubmenuOpen(false);
                  }}
                >
                  {getTaskStateLabel(t, state, definitions)}
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
};
