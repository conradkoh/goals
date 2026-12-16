import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Doc, Id } from '@workspace/backend/convex/_generated/dataModel';
import { useState } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { DomainSelector } from './DomainSelector';

import { CreateGoalInput } from '@/components/atoms/CreateGoalInput';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

beforeAll(() => {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  Element.prototype.scrollIntoView = vi.fn();
});

const USER_ID = 'users:test' as Id<'users'>;
const LONG_DOMAIN_NAME = 'Quarterly Planning, Budgeting, and Cross-Team Operations Reviews';

// Convex document ids are branded strings; tests build fixtures from literal ids.
function makeDomainId(value: string): Id<'domains'> {
  return value as Id<'domains'>;
}

const homeId = makeDomainId('domains:home');
const healthId = makeDomainId('domains:health');
const longId = makeDomainId('domains:long');
const missingId = makeDomainId('domains:missing');
const newDomainId = makeDomainId('domains:new');

const domains = [
  {
    _id: homeId,
    _creationTime: 1,
    userId: USER_ID,
    name: 'Home Maintenance',
    description: 'Tasks related to home upkeep',
    color: '#34C759',
  },
  {
    _id: healthId,
    _creationTime: 2,
    userId: USER_ID,
    name: 'Health & Fitness',
    description: undefined,
    color: '#FF3B30',
  },
  {
    _id: longId,
    _creationTime: 3,
    userId: USER_ID,
    name: LONG_DOMAIN_NAME,
    description: undefined,
    color: '#007AFF',
  },
] as Doc<'domains'>[];

function getCombobox(): HTMLElement {
  return screen.getByRole('combobox', { name: 'Domain' });
}

function getListbox(): HTMLElement {
  return screen.getByRole('listbox', { name: 'Domains' });
}

function getRowByText(text: string): HTMLElement {
  const row = within(getListbox()).getByText(text).closest('[data-slot="command-item"]');
  if (!(row instanceof HTMLElement)) {
    throw new Error(`Command item row not found for ${text}`);
  }
  return row;
}

function getPopup(): HTMLElement {
  const popup = document.querySelector('[data-slot="popover-content"]');
  if (!(popup instanceof HTMLElement)) {
    throw new Error('Popover content not found');
  }
  return popup;
}

async function openSelector(): Promise<HTMLElement> {
  fireEvent.click(getCombobox());
  const search = await screen.findByPlaceholderText('Search domains...');
  await waitFor(() => {
    expect(search).toBeInTheDocument();
  });
  return search;
}

describe('DomainSelector', () => {
  it('shows Uncategorized with a neutral dot when no domain is selected and domain name with its color dot when selected', async () => {
    const { unmount } = render(
      <DomainSelector
        domains={domains}
        selectedDomainId={null}
        onDomainChange={vi.fn()}
        placeholder="Select domain (optional)"
      />
    );

    const combobox = getCombobox();
    expect(combobox).toHaveTextContent('Uncategorized');
    expect(screen.queryByText('Select domain (optional)')).not.toBeInTheDocument();
    expect(combobox.querySelector('span[aria-hidden="true"]')).toHaveClass(
      'bg-muted-foreground/40'
    );
    expect(combobox).toHaveAttribute('aria-haspopup', 'listbox');
    expect(combobox).toHaveClass(
      'h-9',
      'min-w-0',
      'flex-1',
      'shrink',
      'justify-between',
      'gap-1.5',
      'px-2.5',
      'text-left',
      'font-normal'
    );
    expect(combobox).not.toHaveClass('w-fit');

    await openSelector();
    const listbox = getListbox();
    const uncategorizedRow = within(listbox)
      .getByText('Uncategorized')
      .closest('[data-slot="command-item"]');
    const homeRow = getRowByText('Home Maintenance');
    expect(uncategorizedRow?.querySelector('svg')).toHaveClass('opacity-100');
    expect(homeRow.querySelector('svg')).toHaveClass('opacity-0');

    unmount();

    const { unmount: unmountSelected } = render(
      <DomainSelector domains={domains} selectedDomainId={homeId} onDomainChange={vi.fn()} />
    );

    const selectedCombobox = getCombobox();
    expect(selectedCombobox).toHaveTextContent('Home Maintenance');
    expect(selectedCombobox.querySelector('span[aria-hidden="true"]')).toHaveStyle({
      backgroundColor: '#34C759',
    });

    unmountSelected();

    const { unmount: unmountMissing } = render(
      <DomainSelector domains={domains} selectedDomainId={missingId} onDomainChange={vi.fn()} />
    );
    expect(getCombobox()).toHaveTextContent('Uncategorized');
    await openSelector();
    const missingListbox = getListbox();
    const missingUncategorizedRow = within(missingListbox)
      .getByText('Uncategorized')
      .closest('[data-slot="command-item"]');
    expect(missingUncategorizedRow?.querySelector('svg')).toHaveClass('opacity-100');
    const missingHomeRow = within(missingListbox)
      .getByText('Home Maintenance')
      .closest('[data-slot="command-item"]');
    expect(missingHomeRow?.querySelector('svg')).toHaveClass('opacity-0');
    unmountMissing();
  });

  it('opens a focused search input and exposes combobox and listbox roles and labels', async () => {
    render(<DomainSelector domains={domains} selectedDomainId={null} onDomainChange={vi.fn()} />);

    const combobox = getCombobox();
    expect(combobox).toHaveAttribute('aria-expanded', 'false');
    expect(combobox).not.toHaveAttribute('aria-controls');

    const search = await openSelector();

    expect(combobox).toHaveAttribute('aria-expanded', 'true');
    expect(combobox).toHaveAttribute('aria-controls', getListbox().id);
    expect(search).toHaveAttribute('aria-label', 'Search domains');
    const inputWrapper = search.closest('[data-slot="command-input-wrapper"]');
    expect(inputWrapper).toHaveClass('flex', 'h-9', 'items-center', 'gap-2', 'border-b', 'px-3');
    expect(inputWrapper?.querySelector('svg')).not.toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(search);
    });
  });

  it('filters case-insensitively by every word and shows the empty state with the optional create hint', async () => {
    const onDomainCreate = vi.fn(async () => newDomainId);
    const { unmount } = render(
      <DomainSelector
        domains={domains}
        selectedDomainId={null}
        onDomainChange={vi.fn()}
        onDomainCreate={onDomainCreate}
      />
    );

    const search = await openSelector();
    fireEvent.change(search, { target: { value: 'PLANNING cross-team' } });

    await waitFor(() => {
      expect(getRowByText(LONG_DOMAIN_NAME)).toBeVisible();
      expect(getRowByText('Home Maintenance')).not.toBeVisible();
      expect(getRowByText('Uncategorized')).not.toBeVisible();
    });

    fireEvent.change(search, { target: { value: 'zzzz' } });
    await waitFor(() => {
      expect(within(getListbox()).getByText('No domains found.')).toBeVisible();
      expect(within(getListbox()).getByText('Use the + button to create a domain.')).toBeVisible();
    });

    unmount();

    render(<DomainSelector domains={domains} selectedDomainId={null} onDomainChange={vi.fn()} />);
    const searchWithoutCreate = await openSelector();
    fireEvent.change(searchWithoutCreate, { target: { value: 'zzzz' } });
    await waitFor(() => {
      expect(within(getListbox()).getByText('No domains found.')).toBeVisible();
      expect(
        within(getListbox()).queryByText('Use the + button to create a domain.')
      ).not.toBeInTheDocument();
    });
  });

  it('selects a domain by click, calls onDomainChange once, closes the popup, and selects Uncategorized as null', async () => {
    const onDomainChange = vi.fn();
    render(
      <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={onDomainChange} />
    );

    await openSelector();
    fireEvent.click(within(getListbox()).getByText('Home Maintenance'));

    await waitFor(() => {
      expect(onDomainChange).toHaveBeenCalledTimes(1);
      expect(onDomainChange).toHaveBeenCalledWith(homeId);
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
      expect(getCombobox()).toHaveFocus();
    });
    expect(getCombobox()).toHaveAttribute('aria-expanded', 'false');

    onDomainChange.mockClear();
    await openSelector();
    fireEvent.click(within(getListbox()).getByText('Uncategorized'));

    await waitFor(() => {
      expect(onDomainChange).toHaveBeenCalledTimes(1);
      expect(onDomainChange).toHaveBeenCalledWith(null);
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
    });
  });

  it('supports ArrowDown, ArrowDown, Enter selection and Escape close without changing the selection', async () => {
    const onDomainChange = vi.fn();
    render(
      <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={onDomainChange} />
    );

    const search = await openSelector();
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(getRowByText('Uncategorized')).toHaveAttribute('data-selected', 'true');
    });

    fireEvent.keyDown(search, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(getRowByText('Home Maintenance')).toHaveAttribute('data-selected', 'true');
      expect(getRowByText('Home Maintenance')).toHaveClass('data-[selected=true]:bg-accent');
    });

    fireEvent.keyDown(search, { key: 'Enter' });
    await waitFor(() => {
      expect(onDomainChange).toHaveBeenCalledTimes(1);
      expect(onDomainChange).toHaveBeenCalledWith(homeId);
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
      expect(getCombobox()).toHaveFocus();
    });

    await openSelector();
    const reopenedSearch = screen.getByPlaceholderText('Search domains...');
    fireEvent.keyDown(reopenedSearch, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
      expect(getCombobox()).toHaveFocus();
    });
    expect(onDomainChange).toHaveBeenCalledTimes(1);
  });

  it('does not select or close on Enter when the active row is filtered out, and selects a visible active row', async () => {
    const onDomainChange = vi.fn();
    render(
      <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={onDomainChange} />
    );

    const search = await openSelector();
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(getRowByText('Uncategorized')).toHaveAttribute('data-selected', 'true');
    });

    fireEvent.change(search, { target: { value: 'zzzz' } });
    await waitFor(() => {
      expect(within(getListbox()).getByText('No domains found.')).toBeVisible();
    });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(screen.getByPlaceholderText('Search domains...')).toBeInTheDocument();
    expect(onDomainChange).not.toHaveBeenCalled();

    fireEvent.change(search, { target: { value: 'planning' } });
    await waitFor(() => {
      expect(getRowByText(LONG_DOMAIN_NAME)).toBeVisible();
      expect(getRowByText('Uncategorized')).not.toBeVisible();
    });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(screen.getByPlaceholderText('Search domains...')).toBeInTheDocument();
    expect(onDomainChange).not.toHaveBeenCalled();

    fireEvent.keyDown(search, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(getRowByText(LONG_DOMAIN_NAME)).toHaveAttribute('data-selected', 'true');
    });
    fireEvent.keyDown(search, { key: 'Enter' });
    await waitFor(() => {
      expect(onDomainChange).toHaveBeenCalledTimes(1);
      expect(onDomainChange).toHaveBeenCalledWith(longId);
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
    });
  });

  it('keeps Cmd/Ctrl+Enter in the search when a row is active and blocks parent shortcuts', async () => {
    const onDomainChange = vi.fn();
    const onFormSubmit = vi.fn();
    const onParentKeyDown = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onFormSubmit();
        }}
        onKeyDown={onParentKeyDown}
      >
        <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={onDomainChange} />
        <button type="submit">Submit</button>
      </form>
    );

    const search = await openSelector();
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(getRowByText('Uncategorized')).toHaveAttribute('data-selected', 'true');
    });
    onParentKeyDown.mockClear();

    fireEvent.keyDown(search, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(search, { key: 'Enter', ctrlKey: true });

    expect(onDomainChange).not.toHaveBeenCalled();
    expect(onParentKeyDown).not.toHaveBeenCalled();
    expect(onFormSubmit).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Search domains...')).toBeInTheDocument();
    expect(getRowByText('Uncategorized')).toHaveAttribute('data-selected', 'true');
  });

  it('keeps the popup inside the host when portalled is false and in the body portal by default', async () => {
    const { unmount } = render(
      <div data-testid="host">
        <DomainSelector
          domains={domains}
          selectedDomainId={null}
          onDomainChange={vi.fn()}
          portalled={false}
        />
      </div>
    );

    await openSelector();
    expect(
      screen.getByTestId('host').contains(screen.getByPlaceholderText('Search domains...'))
    ).toBe(true);

    unmount();

    render(
      <div data-testid="host">
        <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={vi.fn()} />
      </div>
    );

    await openSelector();
    const search = screen.getByPlaceholderText('Search domains...');
    expect(screen.getByTestId('host').contains(search)).toBe(false);
    expect(document.body.contains(search)).toBe(true);
  });

  it('focuses the search input and closes only the popup on Escape when portalled is false', async () => {
    const onDomainChange = vi.fn();
    render(
      <div data-testid="parent">
        <DomainSelector
          domains={domains}
          selectedDomainId={homeId}
          onDomainChange={onDomainChange}
          portalled={false}
        />
      </div>
    );

    const search = await openSelector();
    await waitFor(() => {
      expect(document.activeElement).toBe(search);
    });

    fireEvent.keyDown(search, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
      expect(getCombobox()).toHaveFocus();
    });
    expect(screen.getByTestId('parent')).toBeInTheDocument();
    expect(onDomainChange).not.toHaveBeenCalled();
  });

  it('truncates only the trigger label and renders full wrapping row labels in the popup', async () => {
    const { unmount } = render(
      <DomainSelector domains={domains} selectedDomainId={longId} onDomainChange={vi.fn()} />
    );

    const triggerLabel = getCombobox().querySelector('span.min-w-0.truncate');
    expect(triggerLabel).not.toBeNull();
    expect(triggerLabel).toHaveTextContent(LONG_DOMAIN_NAME);

    unmount();

    render(<DomainSelector domains={domains} selectedDomainId={null} onDomainChange={vi.fn()} />);
    await openSelector();

    const longLabel = within(getListbox()).getByText(LONG_DOMAIN_NAME);
    expect(longLabel).toHaveTextContent(LONG_DOMAIN_NAME);
    expect(longLabel).toHaveClass(
      'min-w-0',
      'flex-1',
      'whitespace-normal',
      'break-words',
      'text-left',
      'leading-5'
    );
    expect(longLabel).not.toHaveClass('truncate');

    const rowLabels = Array.from(
      getListbox().querySelectorAll('[data-slot="command-item"] > span:last-child')
    );
    expect(rowLabels.length).toBe(4);
    for (const label of rowLabels) {
      expect(label).toHaveClass('whitespace-normal', 'break-words');
      expect(label).not.toHaveClass('truncate', 'whitespace-nowrap');
    }
  });

  it('uses the wide portalled popup class by default and the trigger-width popup class inside dialogs', async () => {
    const { unmount } = render(
      <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={vi.fn()} />
    );
    await openSelector();
    const portalledPopup = getPopup();
    expect(portalledPopup).toHaveClass(
      'w-[max(var(--anchor-width),min(28rem,calc(100vw-1rem)))]',
      'max-h-[min(26rem,var(--available-height))]',
      'max-w-[calc(100vw-1rem)]',
      'overflow-hidden',
      'p-0',
      'bg-popover',
      'text-popover-foreground'
    );
    expect(portalledPopup).not.toHaveClass('w-[var(--anchor-width)]');
    unmount();

    render(
      <DomainSelector
        domains={domains}
        selectedDomainId={null}
        onDomainChange={vi.fn()}
        portalled={false}
      />
    );
    await openSelector();
    const dialogPopup = getPopup();
    expect(dialogPopup).toHaveClass(
      'w-[var(--anchor-width)]',
      'max-h-[min(26rem,var(--available-height))]',
      'max-w-[calc(100vw-1rem)]',
      'overflow-hidden',
      'p-0'
    );
    expect(dialogPopup).not.toHaveClass('w-[max(var(--anchor-width),min(28rem,calc(100vw-1rem)))]');
  });

  it('isolates Enter and Cmd/Ctrl+Enter in the search input from an enclosing form and parent shortcuts', async () => {
    const onFormSubmit = vi.fn();
    const onParentKeyDown = vi.fn();
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onFormSubmit();
        }}
        onKeyDown={onParentKeyDown}
      >
        <DomainSelector domains={domains} selectedDomainId={null} onDomainChange={vi.fn()} />
        <button type="submit">Submit</button>
      </form>
    );

    const search = await openSelector();
    fireEvent.keyDown(search, { key: 'Enter' });
    fireEvent.keyDown(search, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(search, { key: 'Enter', ctrlKey: true });

    expect(onParentKeyDown).not.toHaveBeenCalled();
    expect(onFormSubmit).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText('Search domains...')).toBeInTheDocument();

    fireEvent.keyDown(search, { key: 'ArrowDown' });
    await waitFor(() => {
      expect(getRowByText('Uncategorized')).toHaveAttribute('data-selected', 'true');
    });
    onParentKeyDown.mockClear();
    fireEvent.keyDown(search, { key: 'Enter' });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
    });
    expect(onParentKeyDown).not.toHaveBeenCalled();
    expect(onFormSubmit).not.toHaveBeenCalled();
  });

  it('integrates with CreateGoalInput: Escape keeps the title, selection works, and Enter on the title submits once', async () => {
    function CreateGoalInputHarness({
      onSubmit,
    }: {
      onSubmit: (title: string, domainId: Id<'domains'> | null) => void;
    }) {
      const [title, setTitle] = useState('');
      const [domainId, setDomainId] = useState<Id<'domains'> | null>(null);
      return (
        <CreateGoalInput
          placeholder="Add an adhoc task..."
          value={title}
          onChange={setTitle}
          onSubmit={() => onSubmit(title, domainId)}
        >
          <div className="flex gap-2 items-center">
            <div className="min-w-0 flex-1">
              <DomainSelector
                domains={domains}
                selectedDomainId={domainId}
                onDomainChange={setDomainId}
                onDomainCreate={async () => newDomainId}
              />
            </div>
          </div>
        </CreateGoalInput>
      );
    }

    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<CreateGoalInputHarness onSubmit={onSubmit} />);

    const titleInput = screen.getByPlaceholderText('Add an adhoc task...');
    await user.click(titleInput);
    const combobox = await screen.findByRole('combobox', { name: 'Domain' });
    fireEvent.change(titleInput, { target: { value: 'Buy filters' } });

    fireEvent.click(combobox);
    const search = await screen.findByPlaceholderText('Search domains...');
    await waitFor(() => {
      expect(document.activeElement).toBe(search);
    });

    fireEvent.keyDown(search, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
    });
    expect(titleInput).toHaveValue('Buy filters');
    expect(screen.getByRole('combobox', { name: 'Domain' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('combobox', { name: 'Domain' }));
    await screen.findByPlaceholderText('Search domains...');
    fireEvent.click(within(getListbox()).getByText('Home Maintenance'));
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
    });
    expect(screen.getByRole('combobox', { name: 'Domain' })).toHaveTextContent('Home Maintenance');

    fireEvent.keyDown(titleInput, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith('Buy filters', homeId);
  });

  it('keeps create and edit domain dialogs and resets selection after delete', async () => {
    const onDomainChange = vi.fn();
    const onDomainDelete = vi.fn().mockResolvedValue(undefined);
    const { unmount } = render(
      <DomainSelector
        domains={domains}
        selectedDomainId={homeId}
        onDomainChange={onDomainChange}
        onDomainCreate={vi.fn()}
        onDomainUpdate={vi.fn()}
        onDomainDelete={onDomainDelete}
      />
    );

    expect(screen.getByRole('button', { name: 'Edit domain' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create new domain' }));
    expect(await screen.findByText('Create New Domain')).toBeInTheDocument();

    unmount();

    onDomainChange.mockClear();
    render(
      <DomainSelector
        domains={domains}
        selectedDomainId={homeId}
        onDomainChange={onDomainChange}
        onDomainCreate={vi.fn()}
        onDomainUpdate={vi.fn()}
        onDomainDelete={onDomainDelete}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit domain' }));
    expect(await screen.findByText('Edit Domain')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Domain' }));

    await waitFor(() => {
      expect(onDomainDelete).toHaveBeenCalledWith(homeId);
      expect(onDomainChange).toHaveBeenCalledWith(null);
    });
  });

  it('keeps a dialog host open and isolates dialog shortcuts when portalled is false', async () => {
    const onDialogShortcut = vi.fn();
    function DialogHarness() {
      const [dialogOpen, setDialogOpen] = useState(true);
      return (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                onDialogShortcut();
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>Adhoc Goal Dialog</DialogTitle>
              <DialogDescription>Adhoc goal dialog description</DialogDescription>
            </DialogHeader>
            <DomainSelector
              domains={domains}
              selectedDomainId={null}
              onDomainChange={vi.fn()}
              portalled={false}
            />
          </DialogContent>
        </Dialog>
      );
    }

    render(<DialogHarness />);
    expect(await screen.findByText('Adhoc Goal Dialog')).toBeInTheDocument();

    fireEvent.click(getCombobox());
    const search = await screen.findByPlaceholderText('Search domains...');
    await waitFor(() => {
      expect(document.activeElement).toBe(search);
    });

    fireEvent.keyDown(search, { key: 'Enter', metaKey: true });
    fireEvent.keyDown(search, { key: 'Enter', ctrlKey: true });
    expect(onDialogShortcut).not.toHaveBeenCalled();

    fireEvent.keyDown(search, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText('Search domains...')).not.toBeInTheDocument();
      expect(getCombobox()).toHaveFocus();
    });
    expect(screen.getByText('Adhoc Goal Dialog')).toBeInTheDocument();
  });

  it('shows only Uncategorized while domains are pending or empty', async () => {
    render(<DomainSelector domains={[]} selectedDomainId={null} onDomainChange={vi.fn()} />);

    const search = await openSelector();
    const listbox = getListbox();
    expect(within(listbox).getAllByRole('option')).toHaveLength(1);
    expect(within(listbox).getByText('Uncategorized')).toBeVisible();

    fireEvent.change(search, { target: { value: 'uncat' } });
    await waitFor(() => {
      expect(getRowByText('Uncategorized')).toBeVisible();
    });

    fireEvent.change(search, { target: { value: 'zzz' } });
    await waitFor(() => {
      expect(within(listbox).getByText('No domains found.')).toBeVisible();
    });
  });
});
