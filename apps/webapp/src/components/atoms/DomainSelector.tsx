import type { Doc, Id } from '@workspace/backend/convex/_generated/dataModel';
import { Check, ChevronsUpDown, Edit2, Plus, Trash2 } from 'lucide-react';
import { type KeyboardEvent, useId, useRef, useState } from 'react';

import { Button, buttonVariants } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

// Apple-inspired color palette with sufficient contrast
const COLOR_PRESETS = [
  { name: 'Red', value: '#FF3B30', light: '#FF453A', dark: '#FF453A' },
  { name: 'Orange', value: '#FF9500', light: '#FF9F0A', dark: '#FF9F0A' },
  { name: 'Yellow', value: '#FFCC00', light: '#FFD60A', dark: '#FFD60A' },
  { name: 'Green', value: '#34C759', light: '#30D158', dark: '#30D158' },
  { name: 'Mint', value: '#00C7BE', light: '#63E6E2', dark: '#63E6E2' },
  { name: 'Teal', value: '#30B0C7', light: '#40CBE0', dark: '#40CBE0' },
  { name: 'Cyan', value: '#32ADE6', light: '#64D2FF', dark: '#64D2FF' },
  { name: 'Blue', value: '#007AFF', light: '#0A84FF', dark: '#0A84FF' },
  { name: 'Indigo', value: '#5856D6', light: '#5E5CE6', dark: '#5E5CE6' },
  { name: 'Purple', value: '#AF52DE', light: '#BF5AF2', dark: '#BF5AF2' },
  { name: 'Pink', value: '#FF2D55', light: '#FF375F', dark: '#FF375F' },
  { name: 'Brown', value: '#A2845E', light: '#AC8E68', dark: '#AC8E68' },
  { name: 'Gray', value: '#8E8E93', light: '#98989D', dark: '#98989D' },
];

interface DomainSelectorProps {
  domains: Doc<'domains'>[];
  selectedDomainId?: Id<'domains'> | null;
  onDomainChange: (domainId: Id<'domains'> | null) => void;
  onDomainCreate?: (name: string, description?: string, color?: string) => Promise<Id<'domains'>>;
  onDomainUpdate?: (
    domainId: Id<'domains'>,
    name: string,
    description?: string,
    color?: string
  ) => Promise<void>;
  onDomainDelete?: (domainId: Id<'domains'>) => Promise<void>;
  allowCreate?: boolean;
  allowEdit?: boolean;
  /** @deprecated Retained for caller compatibility; no selection renders as "Uncategorized". */
  placeholder?: string;
  className?: string;
  /**
   * Render the popup in document.body (default true). Use false inside dialogs so
   * Safari can focus the search input; popup width becomes the trigger width.
   */
  portalled?: boolean;
}

function DomainSelectorTriggerLabel({ selectedDomain }: { selectedDomain?: Doc<'domains'> }) {
  if (selectedDomain) {
    return (
      <>
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: selectedDomain.color || COLOR_PRESETS[7].value }}
          aria-hidden
        />
        <span className="min-w-0 truncate">{selectedDomain.name}</span>
      </>
    );
  }

  return (
    <>
      <span className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40" aria-hidden />
      <span className="min-w-0 truncate text-muted-foreground">Uncategorized</span>
    </>
  );
}

function DomainSelectorOption({
  domain,
  selectedDomainId,
  onSelect,
}: {
  domain: Doc<'domains'>;
  selectedDomainId?: Id<'domains'> | null;
  onSelect: (domainId: Id<'domains'>) => void;
}) {
  const isSelected = selectedDomainId != null && selectedDomainId === domain._id;

  return (
    <CommandItem
      value={domain.name}
      onSelect={() => onSelect(domain._id)}
      className="min-h-9 items-start gap-2 px-2 py-2"
    >
      <Check
        className={cn('mt-0.5 h-4 w-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
        aria-hidden
      />
      <span
        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: domain.color || COLOR_PRESETS[7].value }}
        aria-hidden
      />
      <span className="min-w-0 flex-1 whitespace-normal break-words text-left leading-5">
        {domain.name}
      </span>
    </CommandItem>
  );
}

interface DomainSelectorCommandContentProps {
  domains: Doc<'domains'>[];
  selectedDomainId?: Id<'domains'> | null;
  listboxId: string;
  allowCreate: boolean;
  onDomainCreate?: DomainSelectorProps['onDomainCreate'];
  onSelect: (domainId: Id<'domains'> | null) => void;
}

function DomainSelectorCommandContent({
  domains,
  selectedDomainId,
  listboxId,
  allowCreate,
  onDomainCreate,
  onSelect,
}: DomainSelectorCommandContentProps) {
  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') {
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const commandRoot = event.currentTarget.closest('[data-slot="command"]');
    const activeRow = commandRoot?.querySelector(
      '[data-slot="command-item"][data-selected="true"]'
    );
    if (!activeRow || activeRow.hasAttribute('hidden')) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <Command className="h-auto min-h-0 flex-1 gap-0">
        <CommandInput
          placeholder="Search domains..."
          aria-label="Search domains"
          autoFocus
          onKeyDown={handleSearchKeyDown}
        />
        <CommandList
          id={listboxId}
          role="listbox"
          aria-label="Domains"
          className="h-auto min-h-0 flex-1 overflow-y-auto p-1"
        >
          <CommandEmpty className="py-6 text-center text-sm text-muted-foreground">
            <p className="font-medium text-foreground">No domains found.</p>
            {allowCreate && onDomainCreate && (
              <p className="mt-1 text-xs">Use the + button to create a domain.</p>
            )}
          </CommandEmpty>
          <CommandGroup className="p-0">
            <CommandItem
              value="uncategorized"
              onSelect={() => onSelect(null)}
              className="min-h-9 items-start gap-2 px-2 py-2"
            >
              <Check
                className={cn(
                  'mt-0.5 h-4 w-4 shrink-0',
                  selectedDomainId == null ? 'opacity-100' : 'opacity-0'
                )}
                aria-hidden
              />
              <span
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40"
                aria-hidden
              />
              <span className="min-w-0 flex-1 whitespace-normal break-words text-left leading-5 text-muted-foreground">
                Uncategorized
              </span>
            </CommandItem>
            {domains.map((domain) => (
              <DomainSelectorOption
                key={domain._id}
                domain={domain}
                selectedDomainId={selectedDomainId}
                onSelect={onSelect}
              />
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </div>
  );
}

export function DomainSelector({
  domains,
  selectedDomainId,
  onDomainChange,
  onDomainCreate,
  onDomainUpdate,
  onDomainDelete,
  allowCreate = true,
  allowEdit = true,
  className,
  portalled = true,
}: DomainSelectorProps) {
  const [open, setOpen] = useState(false);
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocusRef = useRef(false);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [newDomainName, setNewDomainName] = useState('');
  const [newDomainDescription, setNewDomainDescription] = useState('');
  const [newDomainColor, setNewDomainColor] = useState(COLOR_PRESETS[7].value); // Default to Blue
  const [editingDomain, setEditingDomain] = useState<Doc<'domains'> | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const selectedDomain = domains.find((d) => d._id === selectedDomainId);
  const effectiveSelectedDomainId = selectedDomain?._id ?? null;

  const handleSelect = (domainId: Id<'domains'> | null) => {
    shouldRestoreFocusRef.current = true;
    onDomainChange(domainId);
    setOpen(false);
  };

  const handleCreateDomain = async () => {
    if (!newDomainName.trim() || !onDomainCreate) return;

    try {
      const newDomainId = await onDomainCreate(
        newDomainName.trim(),
        newDomainDescription.trim(),
        newDomainColor
      );
      onDomainChange(newDomainId);
      setNewDomainName('');
      setNewDomainDescription('');
      setNewDomainColor(COLOR_PRESETS[7].value);
      setIsCreateDialogOpen(false);
    } catch (error) {
      console.error('Failed to create domain:', error);
    }
  };

  const handleEditClick = () => {
    if (selectedDomain) {
      setEditingDomain(selectedDomain);
      setDeleteError(null);
      setIsEditDialogOpen(true);
    }
  };

  const handleUpdateDomain = async () => {
    if (!editingDomain || !editingDomain.name.trim() || !onDomainUpdate) return;

    try {
      await onDomainUpdate(
        editingDomain._id,
        editingDomain.name.trim(),
        editingDomain.description?.trim(),
        editingDomain.color
      );
      setIsEditDialogOpen(false);
      setEditingDomain(null);
    } catch (error) {
      console.error('Failed to update domain:', error);
    }
  };

  const handleDeleteDomain = async () => {
    if (!editingDomain || !onDomainDelete) return;

    try {
      await onDomainDelete(editingDomain._id);
      onDomainChange(null); // Reset selection
      setIsEditDialogOpen(false);
      setEditingDomain(null);
    } catch (error) {
      console.error('Failed to delete domain:', error);
      setDeleteError(
        error instanceof Error ? error.message : 'Failed to delete domain. Please try again.'
      );
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1">
          <Popover
            modal
            open={open}
            onOpenChange={(nextOpen, eventDetails) => {
              if (nextOpen) {
                shouldRestoreFocusRef.current = false;
              } else if (eventDetails.reason === 'escape-key') {
                shouldRestoreFocusRef.current = true;
              }
              setOpen(nextOpen);
            }}
            onOpenChangeComplete={(nextOpen) => {
              if (!nextOpen && shouldRestoreFocusRef.current) {
                shouldRestoreFocusRef.current = false;
                triggerRef.current?.focus();
              }
            }}
          >
            <PopoverTrigger
              ref={triggerRef}
              type="button"
              role="combobox"
              aria-label="Domain"
              aria-expanded={open}
              aria-haspopup="listbox"
              aria-controls={open ? listboxId : undefined}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                'h-9 min-w-0 flex-1 shrink justify-between gap-1.5 px-2.5 text-left font-normal',
                className
              )}
            >
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <DomainSelectorTriggerLabel selectedDomain={selectedDomain} />
              </span>
              <ChevronsUpDown className="ml-1 h-4 w-4 shrink-0 opacity-50" aria-hidden />
            </PopoverTrigger>
            <PopoverContent
              portalled={portalled}
              align="start"
              side="bottom"
              sideOffset={4}
              className={cn(
                'max-h-[min(26rem,var(--available-height))] max-w-[calc(100vw-1rem)] overflow-hidden p-0',
                portalled
                  ? 'w-[max(var(--anchor-width),min(28rem,calc(100vw-1rem)))]'
                  : 'w-[var(--anchor-width)]'
              )}
            >
              <DomainSelectorCommandContent
                domains={domains}
                selectedDomainId={effectiveSelectedDomainId}
                listboxId={listboxId}
                allowCreate={allowCreate}
                onDomainCreate={onDomainCreate}
                onSelect={handleSelect}
              />
            </PopoverContent>
          </Popover>
        </div>

        {allowEdit && selectedDomain && onDomainUpdate && onDomainDelete && (
          <Button
            variant="outline"
            size="icon"
            onClick={handleEditClick}
            className="flex-shrink-0"
            title="Edit domain"
            aria-label="Edit domain"
          >
            <Edit2 className="h-4 w-4" />
          </Button>
        )}

        {allowCreate && onDomainCreate && (
          <Button
            variant="outline"
            size="icon"
            onClick={() => setIsCreateDialogOpen(true)}
            className="flex-shrink-0"
            title="Create new domain"
            aria-label="Create new domain"
          >
            <Plus className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Create Domain Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && newDomainName.trim()) {
              e.preventDefault();
              handleCreateDomain();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Create New Domain</DialogTitle>
            <DialogDescription>
              Domains help you group adhoc tasks into meaningful buckets (e.g. Home, Health, Work).
              You can always rename or recolor them later.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="domain-name">Name</Label>
              <Input
                id="domain-name"
                value={newDomainName}
                onChange={(e) => setNewDomainName(e.target.value)}
                placeholder="e.g., Home Maintenance"
                autoFocus
              />
            </div>
            <div>
              <Label htmlFor="domain-description">Description (optional)</Label>
              <Textarea
                id="domain-description"
                value={newDomainDescription}
                onChange={(e) => setNewDomainDescription(e.target.value)}
                placeholder="Tasks related to home upkeep"
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label>Color</Label>
              <div className="grid grid-cols-7 gap-2 mt-2">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => setNewDomainColor(preset.value)}
                    className={cn(
                      'w-9 h-9 rounded-full border border-border bg-background shadow-sm transition-all hover:scale-110',
                      newDomainColor === preset.value && 'ring-2 ring-offset-2 ring-foreground'
                    )}
                    style={{ backgroundColor: preset.value }}
                    title={preset.name}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <Input
                  type="color"
                  value={newDomainColor}
                  onChange={(e) => setNewDomainColor(e.target.value)}
                  className="h-10 w-12 rounded-md border border-border bg-background shadow-sm cursor-pointer p-1 [appearance-none]"
                />
                <Input
                  value={newDomainColor}
                  onChange={(e) => setNewDomainColor(e.target.value)}
                  placeholder="#007AFF"
                  className="flex-1"
                />
              </div>
            </div>
            <DialogFooter className="mt-2">
              <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreateDomain} disabled={!newDomainName.trim()}>
                Create Domain
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Domain Dialog */}
      {editingDomain && (
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && editingDomain.name.trim()) {
                e.preventDefault();
                handleUpdateDomain();
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>Edit Domain</DialogTitle>
              <DialogDescription>
                Update how this domain appears on adhoc tasks. Changes apply everywhere this domain
                is used.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {/* Live preview */}
              <div className="flex items-center justify-between rounded-md border bg-muted px-3 py-2">
                <div className="flex items-center gap-2">
                  <div
                    className="h-3 w-3 rounded-full"
                    style={{
                      backgroundColor: editingDomain.color || COLOR_PRESETS[7].value,
                    }}
                  />
                  <span className="text-sm font-medium">{editingDomain.name || 'Domain name'}</span>
                </div>
                <span className="hidden text-xs text-muted-foreground sm:inline">
                  Shown as a pill on adhoc tasks for quick scanning.
                </span>
              </div>

              <div>
                <Label htmlFor="edit-domain-name">Name</Label>
                <Input
                  id="edit-domain-name"
                  value={editingDomain.name}
                  onChange={(e) => setEditingDomain({ ...editingDomain, name: e.target.value })}
                  placeholder="e.g., Home Maintenance"
                  autoFocus
                />
              </div>
              <div>
                <Label htmlFor="edit-domain-description">Description (optional)</Label>
                <Textarea
                  id="edit-domain-description"
                  value={editingDomain.description || ''}
                  onChange={(e) =>
                    setEditingDomain({ ...editingDomain, description: e.target.value })
                  }
                  placeholder="Tasks related to home upkeep"
                  rows={2}
                />
              </div>
              <div>
                <Label>Color</Label>
                <div className="grid grid-cols-7 gap-2 mt-2">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => setEditingDomain({ ...editingDomain, color: preset.value })}
                      className={cn(
                        'w-9 h-9 rounded-full border border-border bg-background shadow-sm transition-all hover:scale-110',
                        editingDomain.color === preset.value &&
                          'ring-2 ring-offset-2 ring-foreground'
                      )}
                      style={{ backgroundColor: preset.value }}
                      title={preset.name}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <Input
                    type="color"
                    value={editingDomain.color || COLOR_PRESETS[7].value}
                    onChange={(e) => setEditingDomain({ ...editingDomain, color: e.target.value })}
                    className="h-10 w-12 rounded-md border border-border bg-background shadow-sm cursor-pointer p-1 [appearance-none]"
                  />
                  <Input
                    value={editingDomain.color || ''}
                    onChange={(e) => setEditingDomain({ ...editingDomain, color: e.target.value })}
                    placeholder="#007AFF"
                    className="flex-1"
                  />
                </div>
              </div>
              {deleteError && <p className="text-xs text-destructive pt-1">{deleteError}</p>}
              <DialogFooter className="mt-2 flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  variant="outline"
                  onClick={handleDeleteDomain}
                  className="gap-2 justify-center sm:justify-start border-destructive text-destructive bg-background hover:bg-destructive hover:text-destructive-foreground hover:border-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Domain
                </Button>
                <div className="flex gap-2 sm:justify-end">
                  <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={handleUpdateDomain} disabled={!editingDomain.name.trim()}>
                    Save Changes
                  </Button>
                </div>
              </DialogFooter>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
