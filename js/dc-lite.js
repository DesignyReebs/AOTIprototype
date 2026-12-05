/* dc-lite: a tiny standalone renderer for the prototype's template
   ({{ holes }}, <sc-if>, <sc-for>, onX handlers) on top of Preact.
   No network, no build step. */
(function () {
  var P = window.preact;
  var h = P.h;

  var LITERAL = /^(true|false|null|undefined|-?\d+(\.\d+)?|'[^']*'|"[^"]*")$/;
  function lookup(path, scope) {
    path = path.trim();
    if (LITERAL.test(path)) {
      if (path === 'true') return true;
      if (path === 'false') return false;
      if (path === 'null') return null;
      if (path === 'undefined') return undefined;
      if (path[0] === "'" || path[0] === '"') return path.slice(1, -1);
      return Number(path);
    }
    var parts = path.split('.');
    var v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v == null) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  var HOLE = /\{\{([^}]*)\}\}/g;
  var WHOLE = /^\s*\{\{([^}]*)\}\}\s*$/;
  function str(v) { return v == null || v === false ? '' : String(v); }

  // Compile a value-bearing string into fn(scope) -> value
  function compileValue(s, raw) {
    var m = s.match(WHOLE);
    if (m && raw) { var p = m[1]; return function (sc) { return lookup(p, sc); }; }
    if (s.indexOf('{{') === -1) return function () { return s; };
    var pieces = [];
    var last = 0;
    s.replace(HOLE, function (all, p, idx) {
      pieces.push(s.slice(last, idx));
      pieces.push({ p: p });
      last = idx + all.length;
      return all;
    });
    pieces.push(s.slice(last));
    return function (sc) {
      var out = '';
      for (var i = 0; i < pieces.length; i++) {
        var x = pieces[i];
        out += typeof x === 'string' ? x : str(lookup(x.p, sc));
      }
      return out;
    };
  }

  // Attribute names: HTML parsing lowercases them, map back where it matters.
  var ATTR_MAP = { 'class': 'class', 'for': 'for', 'tabindex': 'tabIndex', 'readonly': 'readOnly' };

  function compileNode(node) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      if (t.indexOf('{{') === -1) return function () { return t; };
      var f = compileValue(t, false);
      return function (sc) { return f(sc); };
    }
    if (node.nodeType !== 1) return null;
    var tag = node.localName;
    var kids = compileChildren(node);

    if (tag === 'sc-if') {
      var cond = compileValue(node.getAttribute('value') || '', true);
      return function (sc) { return cond(sc) ? kids(sc) : null; };
    }
    if (tag === 'sc-for') {
      var list = compileValue(node.getAttribute('list') || '', true);
      var as = node.getAttribute('as') || 'item';
      return function (sc) {
        var arr = list(sc) || [];
        var out = [];
        for (var i = 0; i < arr.length; i++) {
          var s2 = Object.create(sc);
          s2[as] = arr[i];
          s2.$index = i;
          out.push(kids(s2));
        }
        return out;
      };
    }

    var attrs = [];
    for (var i = 0; i < node.attributes.length; i++) {
      var a = node.attributes[i];
      var name = a.name;
      if (name.indexOf('hint-') === 0) continue;
      if (name.indexOf('on') === 0 && name.length > 2) {
        // onclick -> onClick (Preact handles either; keep camel for clarity)
        name = 'on' + name.charAt(2).toUpperCase() + name.slice(3);
      } else if (ATTR_MAP[name]) name = ATTR_MAP[name];
      attrs.push({ name: name, f: compileValue(a.value, true) });
    }
    return function (sc) {
      var props = {};
      for (var j = 0; j < attrs.length; j++) {
        var v = attrs[j].f(sc);
        props[attrs[j].name] = v;
      }
      if (props.id != null) props.key = props.id;
      return h(tag, props, kids(sc));
    };
  }

  function compileChildren(node) {
    var fns = [];
    var src = node.localName === 'template' ? node.content.childNodes : node.childNodes;
    for (var i = 0; i < src.length; i++) {
      var f = compileNode(src[i]);
      if (f) fns.push(f);
    }
    return function (sc) {
      var out = [];
      for (var i = 0; i < fns.length; i++) out.push(fns[i](sc));
      return out;
    };
  }

  // DCLogic: React-style class whose template comes from <template id="dc-template">
  var tplFn = null;
  function DCLogic(props) {
    P.Component.call(this, props);
  }
  DCLogic.prototype = Object.create(P.Component.prototype);
  DCLogic.prototype.constructor = DCLogic;
  DCLogic.prototype.renderVals = function () { return {}; };
  DCLogic.prototype.render = function () {
    var vals = this.renderVals() || {};
    var out = tplFn(vals);
    return h(P.Fragment, null, out);
  };
  window.DCLogic = DCLogic;

  window.dcMount = function (Comp, root) {
    tplFn = compileChildren(document.getElementById('dc-template'));
    P.render(h(Comp, {}), root);
  };
})();
