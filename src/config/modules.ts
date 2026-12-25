// ARM Module Feature Flags
// Allows enabling/disabling modules per branch/environment without touching core CRM code.
export const MODULES = {
  travel: import.meta.env.VITE_MODULE_TRAVEL !== 'false',
  budget: import.meta.env.VITE_MODULE_BUDGET === 'true',
  roadmap: import.meta.env.VITE_MODULE_ROADMAP === 'true',
  projects: import.meta.env.VITE_MODULE_PROJECTS === 'true',
  fcst: import.meta.env.VITE_MODULE_FCST === 'true',
  feedbackHub: import.meta.env.VITE_ENABLE_FEEDBACK === 'true',
  sandboxMode: import.meta.env.VITE_SANDBOX_MODE === 'true',
} as const;
