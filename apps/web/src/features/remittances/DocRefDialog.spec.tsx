import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18next from '@/shared/i18n';
import { DocRefDialog } from '@/features/remittances';

beforeEach(async () => {
  await i18next.changeLanguage('en');
});

const noop = () => {};

describe('DocRefDialog', () => {
  it('saves a web link', async () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog subject="ALLW · 2026-04-07" value={undefined} onSave={onSave} onClose={noop} />,
    );

    fireEvent.change(screen.getByLabelText('Document URL'), {
      target: { value: 'https://example.com/slip.pdf' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith('https://example.com/slip.pdf'));
  });

  it('refuses a link that is not a web URL', async () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog subject="ALLW · 2026-04-07" value={undefined} onSave={onSave} onClose={noop} />,
    );

    fireEvent.change(screen.getByLabelText('Document URL'), {
      target: { value: '/home/me/slip.pdf' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/http:\/\/ or https:\/\//)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('offers to open and remove an existing link', () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog
        subject="ALLW"
        value="https://example.com/a.pdf"
        onSave={onSave}
        onClose={noop}
      />,
    );

    expect(screen.getByRole('link', { name: 'Open document' })).toHaveAttribute(
      'href',
      'https://example.com/a.pdf',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove link' }));
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it('clears when saved empty', async () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog
        subject="ALLW"
        value="https://example.com/a.pdf"
        onSave={onSave}
        onClose={noop}
      />,
    );

    fireEvent.change(screen.getByLabelText('Document URL'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });

  it('dismisses on Escape key and backdrop click', () => {
    const onClose = jest.fn();
    const { container } = render(<DocRefDialog subject="ALLW" onSave={noop} onClose={onClose} />);
    expect(container.querySelector('.dialog-surface .trade-form')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(container.querySelector('.dialog-overlay')!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('rejects hostless URLs like "https://" matching documentLinkSchema', async () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog subject="ALLW · 2026-04-07" value={undefined} onSave={onSave} onClose={noop} />,
    );

    fireEvent.change(screen.getByLabelText('Document URL'), { target: { value: 'https://' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/http:\/\/ or https:\/\//)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('rejects malformed URLs that a loose regex would accept', async () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog subject="ALLW · 2026-04-07" value={undefined} onSave={onSave} onClose={noop} />,
    );

    fireEvent.change(screen.getByLabelText('Document URL'), {
      target: { value: 'https://bad:port' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/http:\/\/ or https:\/\//)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('rejects URLs containing internal whitespace or non-http(s) schemes', async () => {
    const onSave = jest.fn();
    render(
      <DocRefDialog subject="ALLW · 2026-04-07" value={undefined} onSave={onSave} onClose={noop} />,
    );

    fireEvent.change(screen.getByLabelText('Document URL'), {
      target: { value: 'https://example.com/my slip.pdf' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/http:\/\/ or https:\/\//)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Document URL'), {
      target: { value: 'javascript:alert(1)' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/http:\/\/ or https:\/\//)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});
