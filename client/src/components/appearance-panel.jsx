import { Check } from 'lucide-react';
import { useTheme } from '../hooks/use-theme.js';
import { PALETTES } from '../utils/palettes.js';

const GROUPS = [
  { mode: 'light', legend: 'Light mode palette' },
  { mode: 'dark', legend: 'Dark mode palette' },
];

// Profile page: one palette per mode, saved in this browser. The top-bar toggle switches between them.
export function AppearancePanel() {
  const { theme, palettes, choosePalette } = useTheme();

  return (
    <section className="panel" aria-labelledby="profile-appearance-heading">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Personalisation</p>
          <h2 id="profile-appearance-heading">Appearance</h2>
          <p className="muted">Pick a palette for light mode and one for dark mode. Your choice is saved in this browser.</p>
        </div>
      </div>
      {GROUPS.map(({ mode, legend }) => (
        <fieldset className="palette-group" key={mode}>
          <legend>{legend}{theme === mode && <span className="muted"> (showing now)</span>}</legend>
          <div className="palette-options">
            {PALETTES[mode].map((palette) => {
              const selected = palettes[mode] === palette.id;
              return (
                <button
                  key={palette.id}
                  type="button"
                  className="palette-option"
                  aria-pressed={selected}
                  aria-label={`${palette.name} ${mode} palette`}
                  onClick={(event) => choosePalette(mode, palette.id, event.currentTarget)}
                >
                  <span className="palette-preview" data-palette={palette.id} aria-hidden="true">
                    <span className="palette-preview-sidebar" />
                    <span className="palette-preview-body">
                      <span className="palette-preview-card">
                        <span className="palette-preview-lines"><span /><span /></span>
                        <span className="palette-preview-button" />
                      </span>
                    </span>
                  </span>
                  <span className="palette-option-label">
                    {palette.name}
                    {selected && <Check size={15} aria-hidden="true" />}
                  </span>
                  <span className="palette-option-description">{palette.description}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </section>
  );
}
