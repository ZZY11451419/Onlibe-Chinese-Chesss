/**
 * network.js
 * 负责 PeerJS 联网，创建/加入房间，发送/接收标准网络坐标移动消息。
 * 不操作 DOM，不包含象棋规则，不直接修改棋盘状态。
 * 仅暴露全局对象 window.Network。
 */
(function (global) {
  'use strict';

  // 必须已通过 CDN 引入 PeerJS
  if (typeof global.Peer === 'undefined') {
    throw new Error('[network.js] PeerJS is not loaded. Please include PeerJS CDN before network.js.');
  }

  // ---------- 内部状态 ----------
  var peer = null;            // PeerJS 实例
  var conn = null;            // DataConnection 实例
  var roomId = null;          // 当前房间号
  var connectionState = 'idle'; // idle / creating / waiting / connecting / connected / disconnected / error

  // 回调列表
  var moveCallbacks = [];
  var stateCallbacks = [];
  var roomReadyCallbacks = [];
  var errorCallbacks = [];

  // ---------- 工具函数 ----------
  function isInt(value) {
    return typeof value === 'number' && isFinite(value) && Math.floor(value) === value;
  }

  function isStandardCoord(coord) {
    if (!coord || typeof coord !== 'object') return false;
    return isInt(coord.x) && isInt(coord.y) &&
           coord.x >= 0 && coord.x <= 8 &&
           coord.y >= 0 && coord.y <= 9;
  }

  function isStandardMove(move) {
    if (!move || typeof move !== 'object') return false;
    if (move.type !== 'move') return false;
    return isStandardCoord(move.from) && isStandardCoord(move.to);
  }

  function generateRoomId() {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var id = '';
    for (var i = 0; i < 8; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  }

  function setState(newState) {
    if (connectionState !== newState) {
      connectionState = newState;
      for (var i = 0; i < stateCallbacks.length; i++) {
        try {
          stateCallbacks[i](connectionState);
        } catch (e) {
          // 回调异常不能影响 network 内部
        }
      }
    }
  }

  function emitMove(move) {
    for (var i = 0; i < moveCallbacks.length; i++) {
      try {
        moveCallbacks[i](move);
      } catch (e) {
        // 忽略回调异常
      }
    }
  }

  function emitRoomReady() {
    for (var i = 0; i < roomReadyCallbacks.length; i++) {
      try {
        roomReadyCallbacks[i]();
      } catch (e) {
        // 忽略回调异常
      }
    }
  }

  function emitError(err) {
    for (var i = 0; i < errorCallbacks.length; i++) {
      try {
        errorCallbacks[i](err);
      } catch (e) {
        // 忽略回调异常
      }
    }
  }

  // 解析并验证接收到的数据。只接受标准坐标的 move 消息。
  function parseIncomingData(data) {
    var message = data;

    // 如果收到字符串，先尝试 JSON.parse
    if (typeof data === 'string') {
      try {
        message = JSON.parse(data);
      } catch (e) {
        return null;
      }
    }

    if (!message || typeof message !== 'object') return null;
    if (message.type !== 'move') return null;
    if (!isStandardMove(message)) return null;

    // 只提取标准坐标字段，忽略其他任何附加字段
    return {
      type: 'move',
      from: {
        x: message.from.x,
        y: message.from.y
      },
      to: {
        x: message.to.x,
        y: message.to.y
      }
    };
  }

  // 销毁已有 Peer 和连接，但不改变 connectionState
  function destroyPeer() {
    if (conn) {
      try {
        conn.close();
      } catch (e) {
        // 忽略
      }
      conn = null;
    }

    if (peer) {
      try {
        peer.destroy();
      } catch (e) {
        // 忽略
      }
      peer = null;
    }

    roomId = null;
  }

  // 处理 DataConnection 打开
  function handleConnectionOpen() {
    // 防止重复触发
    if (connectionState !== 'connected') {
      setState('connected');
      emitRoomReady();
    }
  }

  // 设置 DataConnection 的事件监听
  function setupConnection(c) {
    // 如果已经有一个打开的连接，拒绝新的连接
    if (conn && conn !== c && conn.open) {
      try {
        c.close();
      } catch (e) {
        // 忽略
      }
      return;
    }

    conn = c;

    if (c.open) {
      handleConnectionOpen();
    } else {
      c.on('open', function () {
        handleConnectionOpen();
      });
    }

    c.on('data', function (data) {
      var move = parseIncomingData(data);
      if (move) {
        emitMove(move);
      }
      // 非法数据：解析失败、type 不是 move、字段缺失、坐标越界，一律忽略
    });

    c.on('close', function () {
      if (conn === c) {
        conn = null;
        setState('disconnected');
      }
    });

    c.on('error', function (err) {
      if (conn === c) {
        setState('error');
        emitError(err);
      }
    });
  }

  // ---------- 对外接口 ----------

  /**
   * 创建房间，创建方为红方。
   * 返回房间号；创建成功后 connectionState 先变为 creating，再变为 waiting。
   */
  function createRoom() {
    destroyPeer();

    roomId = generateRoomId();
    setState('creating');

    try {
      peer = new global.Peer(roomId, { debug: 1 });
    } catch (e) {
      setState('error');
      emitError(e);
      roomId = null;
      peer = null;
      return null;
    }

    peer.on('open', function (id) {
      // 如果服务器分配了不同 id，以服务器为准
      if (roomId !== id) {
        roomId = id;
      }
      setState('waiting');
    });

    peer.on('connection', function (c) {
      setupConnection(c);
    });

    peer.on('disconnected', function () {
      if (connectionState === 'connected' || connectionState === 'waiting' || connectionState === 'connecting') {
        if (conn) {
          try {
            conn.close();
          } catch (e) {
            // 忽略
          }
          conn = null;
        }
        setState('disconnected');
      }
    });

    peer.on('error', function (err) {
      if (err && err.type === 'unavailable-id') {
        roomId = null;
      }
      setState('error');
      emitError(err);
    });

    return roomId;
  }

  /**
   * 加入指定房间，加入方为黑方。
   * @param {string} inputRoomId 用户输入的房间号
   * @returns {boolean} 是否成功发起加入流程
   */
  function joinRoom(inputRoomId) {
    if (typeof inputRoomId !== 'string') return false;

    var targetRoom = inputRoomId.trim();
    if (!targetRoom) {
      setState('error');
      emitError(new Error('Room ID cannot be empty.'));
      return false;
    }

    destroyPeer();

    roomId = targetRoom;
    setState('connecting');

    try {
      peer = new global.Peer({ debug: 1 });
    } catch (e) {
      setState('error');
      emitError(e);
      roomId = null;
      peer = null;
      return false;
    }

    peer.on('open', function () {
      try {
        var c = peer.connect(targetRoom, {
          reliable: true,
          serialization: 'json'
        });
        setupConnection(c);
      } catch (e) {
        setState('error');
        emitError(e);
      }
    });

    peer.on('disconnected', function () {
      if (connectionState === 'connected' || connectionState === 'waiting' || connectionState === 'connecting') {
        if (conn) {
          try {
            conn.close();
          } catch (e) {
            // 忽略
          }
          conn = null;
        }
        setState('disconnected');
      }
    });

    peer.on('error', function (err) {
      setState('error');
      emitError(err);
    });

    return true;
  }

  /**
   * 发送移动消息。只发送标准网络坐标，不校验象棋规则。
   * @param {object} move 形如 { from: {x,y}, to: {x,y} }
   * @returns {boolean} 是否成功发送
   */
  function sendMove(move) {
    if (connectionState !== 'connected' || !conn || !conn.open) {
      emitError(new Error('Cannot send move: connection is not open.'));
      return false;
    }

    // 只允许标准坐标结构，防止意外发送本地坐标或非法字段
    if (!move || typeof move !== 'object' ||
        !isStandardCoord(move.from) || !isStandardCoord(move.to)) {
      emitError(new Error('Invalid move structure. Only standard coordinates are allowed.'));
      return false;
    }

    // 构造标准消息，不包含玩家颜色、回合等字段
    var message = {
      type: 'move',
      from: {
        x: move.from.x,
        y: move.from.y
      },
      to: {
        x: move.to.x,
        y: move.to.y
      }
    };

    try {
      conn.send(message);
      return true;
    } catch (e) {
      emitError(e);
      return false;
    }
  }

  /**
   * 接收并解析数据。仅接受合法的标准坐标 move 消息。
   * 解析成功后通过 onMove 回调通知 game.js。
   * @param {*} data 接收到的原始数据
   */
  function receiveMove(data) {
    var move = parseIncomingData(data);
    if (move) {
      emitMove(move);
    }
  }

  /**
   * 注册接收移动消息的回调。
   * @param {Function} callback 回调参数为标准 move 对象
   */
  function onMove(callback) {
    if (typeof callback === 'function') {
      moveCallbacks.push(callback);
    }
  }

  /**
   * 注册连接状态变化回调。
   * @param {Function} callback 回调参数为 connectionState 字符串
   */
  function onConnectionStateChange(callback) {
    if (typeof callback === 'function') {
      stateCallbacks.push(callback);
    }
  }

  /**
   * 注册双方连接建立后触发的回调。
   * @param {Function} callback 无参数
   */
  function onRoomReady(callback) {
    if (typeof callback === 'function') {
      roomReadyCallbacks.push(callback);
    }
  }

  /**
   * 注册连接错误回调。
   * @param {Function} callback 回调参数为 Error 对象
   */
  function onError(callback) {
    if (typeof callback === 'function') {
      errorCallbacks.push(callback);
    }
  }

  /**
   * 获取当前连接状态。
   * @returns {string}
   */
  function getConnectionState() {
    return connectionState;
  }

  /**
   * 获取当前房间号。
   * @returns {string|null}
   */
  function getRoomId() {
    return roomId;
  }

  // ---------- 暴露全局对象 ----------
  global.Network = {
    createRoom: createRoom,
    joinRoom: joinRoom,
    sendMove: sendMove,
    receiveMove: receiveMove,
    onMove: onMove,
    onConnectionStateChange: onConnectionStateChange,
    onRoomReady: onRoomReady,
    onError: onError,
    getConnectionState: getConnectionState,
    getRoomId: getRoomId
  };

})(window);