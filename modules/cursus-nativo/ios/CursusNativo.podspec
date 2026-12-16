Pod::Spec.new do |s|
  s.name           = 'CursusNativo'
  s.version        = '1.0.0'
  s.summary        = 'Funciones nativas de Cursus'
  s.description    = 'Derivación de clave para la sincronización'
  s.author         = 'Gz-Forge'
  s.homepage       = 'https://github.com/Gz-Forge/Cursus'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
