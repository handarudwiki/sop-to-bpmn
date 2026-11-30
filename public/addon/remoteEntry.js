// Remote Module Federation untuk AlurKerja: scope `flowforge`, modul `flowforge_page` (harus sama dengan konfigurasi External Page).
;(function () {
  var script = document.currentScript
  var ORIGIN = window.FLOWFORGE_URL || (script && script.src ? new URL(script.src).origin : 'http://localhost:5181')
  var React = null

  function FlowForgePage(props) {
    var item = (props && props.props && props.props.item) || {}
    var height = item.height || 'calc(100vh - 160px)'
    return React.createElement('iframe', {
      src: ORIGIN + '/#/portofolio',
      title: 'FlowForge',
      allow: 'clipboard-read; clipboard-write',
      style: { display: 'block', width: '100%', height: height, minHeight: 640, border: '1px solid #e5e7eb', borderRadius: 12, background: '#fff' },
    })
  }

  window.flowforge = {
    init: function (shareScope) {
      var shared = shareScope && shareScope.react
      var version = shared && Object.keys(shared)[0]
      if (!version) return Promise.reject(new Error('FlowForge: host tidak membagikan React'))
      return Promise.resolve(shared[version].get()).then(function (factory) {
        var mod = typeof factory === 'function' ? factory() : factory
        React = mod && mod.createElement ? mod : mod && mod.default
      })
    },
    get: function (name) {
      if (String(name).replace(/^\.\//, '') !== 'flowforge_page') return Promise.reject(new Error('FlowForge: modul tidak dikenal ' + name))
      return Promise.resolve(function () {
        return { __esModule: true, default: FlowForgePage }
      })
    },
  }
})()
