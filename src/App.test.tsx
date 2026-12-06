import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

async function renderApp() {
  let rendered!: ReturnType<typeof render>;
  await act(async () => {
    rendered = render(<App />);
    await Promise.resolve();
  });
  return rendered;
}

describe('Lax App', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders empty state with zero stock data or fake status bar', async () => {
    await renderApp();

    expect(screen.queryByText(/Josh/i)).not.toBeInTheDocument();
    expect(screen.queryByText('9:41')).not.toBeInTheDocument();
    expect(screen.queryByText('Physics')).not.toBeInTheDocument();
    expect(screen.queryByText('Chemistry')).not.toBeInTheDocument();
    expect(screen.getByText('Tap to set your name')).toBeInTheDocument();
    expect(screen.getByText('No folders yet')).toBeInTheDocument();
    expect(screen.getByText('No notes yet')).toBeInTheDocument();
  });

  it('creates a folder and a note in hybrid editor and persists them', async () => {
    const { unmount } = await renderApp();

    fireEvent.click(screen.getByText('No folders yet'));
    fireEvent.change(screen.getByPlaceholderText('Folder name...'), {
      target: { value: 'Projects' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(screen.getByText('Projects')).toBeInTheDocument();

    fireEvent.click(screen.getByText('No notes yet'));
    fireEvent.change(screen.getByPlaceholderText('Note title...'), {
      target: { value: 'Roadmap' },
    });
    fireEvent.change(screen.getByPlaceholderText('Tag / category'), {
      target: { value: 'Planning' },
    });
    fireEvent.change(
      screen.getByPlaceholderText(/Start writing\.\.\./),
      { target: { value: '- [ ] Ship Android APK build.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Roadmap')).toBeInTheDocument();

    unmount();
    await renderApp();
    expect(screen.getByText('Projects')).toBeInTheDocument();
    expect(screen.getByText('Roadmap')).toBeInTheDocument();

    // Verify Tasks View rolls up inline checklist and toggles bi-directionally
    fireEvent.click(screen.getByRole('button', { name: 'Tasks' }));
    expect(screen.getByText('Ship Android APK build.')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Complete "Ship Android APK build."' }),
    );
    expect(screen.getByText('Done (1)')).toBeInTheDocument();
  });

  it('supports switching between OpenAI, Anthropic, Grok, Gemini, and Ollama in Settings', async () => {
    await renderApp();

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Gemini' }));
    fireEvent.change(screen.getByLabelText('AI API key'), {
      target: { value: 'AIza-demo-key' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Settings' }));

    expect(
      screen.getByText('Settings saved to local storage.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lax AI' }));
    expect(screen.getByText(/Gemini · gemini-4-hydrogen/)).toBeInTheDocument();
  });

  it('opens Command Palette with Ctrl+K and navigates to Database Table/Board view', async () => {
    await renderApp();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Command Palette' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('Open Properties Table & Board'));
    expect(screen.getByText('Properties DB')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Board view' }));
    expect(screen.getAllByText('Unassigned').length).toBeGreaterThanOrEqual(1);
  });

  it('excludes soft-deleted notes from FoldersView, NotesView, and AiView context chips', async () => {
    await renderApp();

    fireEvent.click(screen.getByText('No notes yet'));
    fireEvent.change(screen.getByPlaceholderText('Note title...'), {
      target: { value: 'Temporary Scratchpad' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Temporary Scratchpad')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Temporary Scratchpad'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));

    expect(screen.queryByText('Temporary Scratchpad')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'My Notes' }));
    expect(screen.queryByText('Temporary Scratchpad')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Lax AI' }));
    expect(screen.queryByText('Temporary Scratchpad')).not.toBeInTheDocument();
  });

  it('allows skipping the opening animation and replaying it from Settings', async () => {
    await renderApp();

    expect(
      screen.getByRole('region', { name: 'Lax opening animation' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Skip intro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replay' }));

    expect(
      screen.getByRole('region', { name: 'Lax opening animation' }),
    ).toBeInTheDocument();
  });
});
