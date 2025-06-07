// __esModule
true

// DiagnosticType
[object Object]

// diagnosticDeprecate
function diagnosticDeprecate(path, options) {
  add(DiagnosticType.Deprecation, path, options);
}

// diagnosticError
function diagnosticError(path, options) {
  add(DiagnosticType.Error, path, options);
}

// diagnosticSuggest
function diagnosticSuggest(path, options) {
  add(DiagnosticType.Suggestion, path, options);
}

// diagnosticWarn
function diagnosticWarn(path, options) {
  add(DiagnosticType.Warning, path, options);
}
