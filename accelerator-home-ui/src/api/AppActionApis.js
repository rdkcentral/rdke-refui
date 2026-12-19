/**
 * If not stated otherwise in this file or this component's LICENSE
 * file the following copyright and licenses apply:
 *
 * Copyright 2026 RDK Management
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 **/
import ThunderJS from 'ThunderJS';
import { CONFIG, GLOBALS } from '../Config/Config.js'

class AppAction {
    constructor() {
        if (AppAction._instance) {
            return AppAction._instance;
        }
        const enableDebug = true;
        const noop = () => {};
        const logger = (fn, tag) => (...args) => fn(`${tag}${args.join(' ')}`);
        this.logtag = 'AppActionApi: ';
        this.INFO = enableDebug ? logger(console.info, this.logtag) : noop;
        this.LOG = enableDebug ? logger(console.log, this.logtag) : noop;
        this.ERR = logger(console.error, this.logtag);
        this.WARN = logger(console.warn, this.logtag);

        this.thunder = ThunderJS(CONFIG.thunderConfig);
        this.callsign = 'org.rdk.AppActions';
        AppAction._instance = this;
        this._eventCb = new Map();
        this.thunder.call('Controller', `status@${this.callsign}`).then(result => {
            if (result && result.length > 0 && result[0].state === 'activated') {
                this.thunder.on(this.callsign, 'onActionStartRequest', notification => {
                    this.LOG(`onActionStartRequest received: ${JSON.stringify(notification)}`);
                    if (this._eventCb.has('onActionStartRequest')) {
                        this._eventCb.get('onActionStartRequest')(notification);
                    }
                });
            }
        }).catch(error => {
            this.ERR(`getStatus error: ${error}`);
        });
    }

    static getInstance() {
        if (!AppAction._instance) {
            AppAction._instance = new AppAction();
        }
        return AppAction._instance;
    }

    register(callback) {
        this._eventCb.set('onActionStartRequest', callback);
    }

    unregister(callback) {
        if (callback) {
            if (this._eventCb.has('onActionStartRequest') && this._eventCb.get('onActionStartRequest') === callback) {
                this._eventCb.delete('onActionStartRequest');
            }
        } else {
            this.WARN(`${this.logtag} unregister - clearing all registered callbacks`);
            this._eventCb.clear();
        }
    }

    actionStart(intent, handlerAppId, initiator = GLOBALS?._selfclientAppName ?? '') {
        const param = { intent, handlerAppId, initiator };
        return this.thunder.call(this.callsign, 'actionStart', param).then(result => {
            this.LOG(`actionStart result: ${JSON.stringify(result)}`);
            return result;
        }).catch(error => {
            this.ERR(`actionStart error: ${error}`);
            throw error;
        });
    }
}

AppAction._instance = null;
export default AppAction;
