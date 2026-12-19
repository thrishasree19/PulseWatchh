import { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Loader2, X } from 'lucide-react';

const DEFAULT_VALUES = {
  name: '',
  url: '',
  method: 'GET',
  expectedStatus: '200',
  intervalMinutes: '5',
  timeoutMs: '5000',
  isActive: true,
};

/**
 * Validates form fields and returns a map of field -> error message.
 *
 * @param {typeof DEFAULT_VALUES} values
 * @returns {Record<string, string>}
 */
function validateMonitorValues(values) {
  const errors = {};

  const trimmedName = values.name.trim();
  if (!trimmedName) {
    errors.name = 'Monitor name is required.';
  } else if (trimmedName.length > 100) {
    errors.name = 'Monitor name must be 100 characters or fewer.';
  }

  const trimmedUrl = values.url.trim();
  if (!trimmedUrl) {
    errors.url = 'Target URL is required.';
  } else {
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.url = 'URL must use http:// or https:// protocol.';
      }
    } catch {
      errors.url = 'Please enter a valid URL (e.g. https://api.example.com/health).';
    }
  }

  if (values.method !== 'GET' && values.method !== 'HEAD') {
    errors.method = 'Method must be GET or HEAD.';
  }

  const expectedStatus = Number(values.expectedStatus);
  if (
    !Number.isInteger(expectedStatus) ||
    expectedStatus < 100 ||
    expectedStatus > 599
  ) {
    errors.expectedStatus = 'Expected status must be an integer between 100 and 599.';
  }

  const intervalMinutes = Number(values.intervalMinutes);
  if (![1, 5, 15].includes(intervalMinutes)) {
    errors.intervalMinutes = 'Interval must be 1, 5, or 15 minutes.';
  }

  const timeoutMs = Number(values.timeoutMs);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 15000) {
    errors.timeoutMs = 'Timeout must be between 1000 and 15000 ms.';
  }

  return errors;
}

/**
 * Native `<dialog>` modal for creating or editing a PulseWatch monitor.
 *
 * Uses native `showModal()` top-layer rendering, `closedby="any"` with a
 * pointer-coordinate outside-rect fallback for Safari, and accessible inline validation.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {import('../services/api.js').Monitor | null} [props.initialMonitor=null]
 * @param {() => void} props.onClose
 * @param {(payload: import('../services/api.js').MonitorPayload) => Promise<void>} props.onSubmit
 */
export default function MonitorFormModal({
  isOpen,
  initialMonitor = null,
  onClose,
  onSubmit,
}) {
  const dialogRef = useRef(null);
  const nameInputRef = useRef(null);
  const urlInputRef = useRef(null);
  const expectedStatusInputRef = useRef(null);
  const timeoutInputRef = useRef(null);
  const pointerDownOutsideRef = useRef(false);

  const headingId = useId();
  const nameErrorId = useId();
  const urlErrorId = useId();
  const expectedStatusErrorId = useId();
  const intervalErrorId = useId();
  const timeoutErrorId = useId();

  const isEditMode = Boolean(initialMonitor?._id);

  const [values, setValues] = useState(DEFAULT_VALUES);
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync form state whenever modal opens or initialMonitor changes
  useEffect(() => {
    if (!isOpen) return;
    if (initialMonitor) {
      setValues({
        name: initialMonitor.name ?? '',
        url: initialMonitor.url ?? '',
        method: initialMonitor.method ?? 'GET',
        expectedStatus: String(initialMonitor.expectedStatus ?? 200),
        intervalMinutes: String(initialMonitor.intervalMinutes ?? 5),
        timeoutMs: String(initialMonitor.timeoutMs ?? 5000),
        isActive:
          typeof initialMonitor.isActive === 'boolean'
            ? initialMonitor.isActive
            : true,
      });
    } else {
      setValues(DEFAULT_VALUES);
    }
    setTouched({});
    setErrors({});
    setServerError('');
    setIsSubmitting(false);
  }, [isOpen, initialMonitor]);

  // Open / close native <dialog> via showModal() and close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      nameInputRef.current?.focus();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari fallback for closedby="any": dismiss when pointerdown & click occur outside rect
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return undefined;

    const isOutsideDialog = (clientX, clientY) => {
      const rect = dialog.getBoundingClientRect();
      return !(
        rect.top <= clientY &&
        clientY <= rect.top + rect.height &&
        rect.left <= clientX &&
        clientX <= rect.left + rect.width
      );
    };

    const handlePointerDown = (event) => {
      pointerDownOutsideRef.current =
        event.target === dialog && isOutsideDialog(event.clientX, event.clientY);
    };

    const handleClick = (event) => {
      if (isSubmitting) return;
      if (
        pointerDownOutsideRef.current &&
        event.target === dialog &&
        isOutsideDialog(event.clientX, event.clientY)
      ) {
        dialog.close();
      }
      pointerDownOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('click', handleClick);

    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('click', handleClick);
    };
  }, [isSubmitting]);

  const handleFieldChange = (field, nextValue) => {
    const updated = { ...values, [field]: nextValue };
    setValues(updated);
    if (touched[field]) {
      const nextErrors = validateMonitorValues(updated);
      setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
    }
  };

  const handleFieldBlur = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const nextErrors = validateMonitorValues(values);
    setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
  };

  const focusFirstInvalidField = (validationErrors) => {
    if (validationErrors.name) {
      nameInputRef.current?.focus();
    } else if (validationErrors.url) {
      urlInputRef.current?.focus();
    } else if (validationErrors.expectedStatus) {
      expectedStatusInputRef.current?.focus();
    } else if (validationErrors.timeoutMs) {
      timeoutInputRef.current?.focus();
    }
  };

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    setServerError('');

    const validationErrors = validateMonitorValues(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setTouched({
        name: true,
        url: true,
        method: true,
        expectedStatus: true,
        intervalMinutes: true,
        timeoutMs: true,
      });
      focusFirstInvalidField(validationErrors);
      return;
    }

    const payload = {
      name: values.name.trim(),
      url: values.url.trim(),
      method: values.method,
      expectedStatus: Number(values.expectedStatus),
      intervalMinutes: Number(values.intervalMinutes),
      timeoutMs: Number(values.timeoutMs),
      isActive: Boolean(values.isActive),
    };

    try {
      setIsSubmitting(true);
      await onSubmit(payload);
    } catch (err) {
      const details = Array.isArray(err?.details)
        ? err.details.map((d) => d.message || String(d)).join(' ')
        : '';
      setServerError(
        details ? `${err.message} ${details}` : err?.message || 'Failed to save monitor.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNativeCancel = (event) => {
    if (isSubmitting) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    onClose();
  };

  const handleNativeClose = () => {
    if (isOpen && !isSubmitting) {
      onClose();
    }
  };

  const nameError = touched.name ? errors.name : undefined;
  const urlError = touched.url ? errors.url : undefined;
  const expectedStatusError = touched.expectedStatus
    ? errors.expectedStatus
    : undefined;
  const intervalError = touched.intervalMinutes
    ? errors.intervalMinutes
    : undefined;
  const timeoutError = touched.timeoutMs ? errors.timeoutMs : undefined;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={headingId}
      onCancel={handleNativeCancel}
      onClose={handleNativeClose}
      className="m-auto w-[min(100%-2rem,34rem)] rounded-2xl border border-slate-800 bg-slate-900 p-0 text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
        <h1 id={headingId} className="text-lg font-semibold text-slate-100">
          {isEditMode ? 'Edit Monitor' : 'Create Monitor'}
        </h1>
        <button
          type="button"
          onClick={() => !isSubmitting && onClose()}
          disabled={isSubmitting}
          aria-label="Close modal"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleFormSubmit} noValidate className="space-y-4 px-6 py-5">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/50 p-3 text-sm text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        {/* Monitor Name */}
        <div>
          <label
            htmlFor="monitor-name"
            className="mb-1.5 block text-sm font-medium text-slate-200"
          >
            Monitor Name
          </label>
          <input
            ref={nameInputRef}
            id="monitor-name"
            name="name"
            type="text"
            required
            autoFocus
            maxLength={100}
            value={values.name}
            onChange={(e) => handleFieldChange('name', e.target.value)}
            onBlur={() => handleFieldBlur('name')}
            aria-invalid={nameError ? 'true' : 'false'}
            aria-describedby={nameError ? nameErrorId : undefined}
            placeholder="e.g. Production Auth API"
            className={`min-h-[44px] w-full rounded-lg border bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 ${
              nameError ? 'border-rose-500' : 'border-slate-700 focus:border-sky-500'
            }`}
          />
          {nameError && (
            <p id={nameErrorId} className="mt-1.5 text-xs text-rose-400">
              {nameError}
            </p>
          )}
        </div>

        {/* Target URL */}
        <div>
          <label
            htmlFor="monitor-url"
            className="mb-1.5 block text-sm font-medium text-slate-200"
          >
            Target Endpoint URL
          </label>
          <input
            ref={urlInputRef}
            id="monitor-url"
            name="url"
            type="url"
            required
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={values.url}
            onChange={(e) => handleFieldChange('url', e.target.value)}
            onBlur={() => handleFieldBlur('url')}
            aria-invalid={urlError ? 'true' : 'false'}
            aria-describedby={urlError ? urlErrorId : undefined}
            placeholder="https://api.example.com/health"
            className={`min-h-[44px] w-full rounded-lg border bg-slate-950 px-3.5 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-500 ${
              urlError ? 'border-rose-500' : 'border-slate-700 focus:border-sky-500'
            }`}
          />
          {urlError && (
            <p id={urlErrorId} className="mt-1.5 text-xs text-rose-400">
              {urlError}
            </p>
          )}
        </div>

        {/* Method & Expected Status */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="monitor-method"
              className="mb-1.5 block text-sm font-medium text-slate-200"
            >
              HTTP Method
            </label>
            <select
              id="monitor-method"
              name="method"
              value={values.method}
              onChange={(e) => handleFieldChange('method', e.target.value)}
              onBlur={() => handleFieldBlur('method')}
              aria-invalid={errors.method ? 'true' : 'false'}
              className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-sky-500"
            >
              <option value="GET">GET</option>
              <option value="HEAD">HEAD</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="monitor-expected-status"
              className="mb-1.5 block text-sm font-medium text-slate-200"
            >
              Expected HTTP Status
            </label>
            <input
              ref={expectedStatusInputRef}
              id="monitor-expected-status"
              name="expectedStatus"
              type="number"
              min={100}
              max={599}
              required
              value={values.expectedStatus}
              onChange={(e) => handleFieldChange('expectedStatus', e.target.value)}
              onBlur={() => handleFieldBlur('expectedStatus')}
              aria-invalid={expectedStatusError ? 'true' : 'false'}
              aria-describedby={
                expectedStatusError ? expectedStatusErrorId : undefined
              }
              className={`min-h-[44px] w-full rounded-lg border bg-slate-950 px-3.5 py-2 font-mono text-sm tabular-nums text-slate-100 ${
                expectedStatusError
                  ? 'border-rose-500'
                  : 'border-slate-700 focus:border-sky-500'
              }`}
            />
            {expectedStatusError && (
              <p id={expectedStatusErrorId} className="mt-1.5 text-xs text-rose-400">
                {expectedStatusError}
              </p>
            )}
          </div>
        </div>

        {/* Interval & Timeout */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="monitor-interval"
              className="mb-1.5 block text-sm font-medium text-slate-200"
            >
              Check Interval
            </label>
            <select
              id="monitor-interval"
              name="intervalMinutes"
              value={values.intervalMinutes}
              onChange={(e) => handleFieldChange('intervalMinutes', e.target.value)}
              onBlur={() => handleFieldBlur('intervalMinutes')}
              aria-invalid={intervalError ? 'true' : 'false'}
              aria-describedby={intervalError ? intervalErrorId : undefined}
              className="min-h-[44px] w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-sky-500"
            >
              <option value="1">Every 1 minute</option>
              <option value="5">Every 5 minutes</option>
              <option value="15">Every 15 minutes</option>
            </select>
            {intervalError && (
              <p id={intervalErrorId} className="mt-1.5 text-xs text-rose-400">
                {intervalError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="monitor-timeout"
              className="mb-1.5 block text-sm font-medium text-slate-200"
            >
              Timeout (ms)
            </label>
            <input
              ref={timeoutInputRef}
              id="monitor-timeout"
              name="timeoutMs"
              type="number"
              min={1000}
              max={15000}
              step={500}
              required
              value={values.timeoutMs}
              onChange={(e) => handleFieldChange('timeoutMs', e.target.value)}
              onBlur={() => handleFieldBlur('timeoutMs')}
              aria-invalid={timeoutError ? 'true' : 'false'}
              aria-describedby={timeoutError ? timeoutErrorId : undefined}
              className={`min-h-[44px] w-full rounded-lg border bg-slate-950 px-3.5 py-2 font-mono text-sm tabular-nums text-slate-100 ${
                timeoutError
                  ? 'border-rose-500'
                  : 'border-slate-700 focus:border-sky-500'
              }`}
            />
            {timeoutError && (
              <p id={timeoutErrorId} className="mt-1.5 text-xs text-rose-400">
                {timeoutError}
              </p>
            )}
          </div>
        </div>

        {/* Active toggle */}
        <div className="pt-1">
          <label
            htmlFor="monitor-active"
            className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2 text-sm text-slate-200 hover:border-slate-700"
          >
            <input
              id="monitor-active"
              name="isActive"
              type="checkbox"
              checked={values.isActive}
              onChange={(e) => handleFieldChange('isActive', e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
            />
            <span>Active — run automated background checks on schedule</span>
          </label>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={() => !isSubmitting && onClose()}
            disabled={isSubmitting}
            className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sky-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>
              {isSubmitting
                ? 'Saving…'
                : isEditMode
                  ? 'Save Changes'
                  : 'Create Monitor'}
            </span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
