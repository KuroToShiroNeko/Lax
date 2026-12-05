import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('Lax App', () => {
  it('renders empty state with zero stock data or fake status bar', () => {
    render(<App />);

    expect(screen.queryByText(/Josh/i)).not.toBeInTheDocument();
    expect(screen.queryByText('9:41')).not.toBeInTheDocument();
    expect(screen.queryByText('Physics')).not.toBeInTheDocument();
    expect(screen.queryByText('Chemistry')).not.toBeInTheDocument();
    expect(screen.getByText('Tap to set your name')).toBeInTheDocument();
    expect(screen.getByText('No folders yet')).toBeInTheDocument();
    expect(screen.getByText('No notes yet')).toBeInTheDocument();
  });

  it('creates a folder and a note and persists them in localStorage', () => {
    const { unmount } = render(<App />);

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
      screen.getByPlaceholderText('Start writing your thoughts...'),
      { target: { value: 'Ship Android APK build.' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText('Roadmap')).toBeInTheDocument();

    unmount();
    render(<App />);
    expect(screen.getByText('Projects')).toBeInTheDocument();
    expect(screen.getByText('Roadmap')).toBeInTheDocument();
  });
});
