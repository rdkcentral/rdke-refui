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

import AppActionApi from './api/AppActionApis.js';
import DIALManager from './DIALManager.js';

const ActionType = {
    ACTION_APP_LAUNCH: 'org.rdk.app.launch',
    ACTION_METRICS_SEND: 'org.rdk.app.metrics.send',
    ACTION_WATCHHISTORY_SEND: 'org.rdk.app.watchhistory.send',
    ACTION_DAB_REQUEST: 'org.rdk.dab.request',
    ACTION_APITOKEN_SET: 'org.rdk.app.apitoken.set',
    ACTION_SIGNEDIN_SET: 'org.rdk.app.signedin.set',
    ACTION_IDENTIFIER_SET: 'org.rdk.app.identifier.set'
};

class AppActionManager {
    static _instance = null;
    constructor() {
        if (AppActionManager._instance) {
            return AppActionManager._instance;
        }
        const noop = () => {};
        const logger = (fn, tag) => (...args) => fn(`${tag}${args.join(' ')}`);
        this.callsign = 'org.rdk.AppActions';
        this.logtag = 'AppActionMgr: ';
        this.AppActionApi = AppActionApi.getInstance();
        this.INFO = noop;
        this.LOG = noop;
        this.ERR = logger(console.error, this.logtag);
        this.WARN = logger(console.warn, this.logtag);
        this.eventListeners = {};
        AppActionManager._instance = this;
    }

    /* Private */
    static getInstance() {
        if (!AppActionManager._instance) {
            AppActionManager._instance = new AppActionManager();
        }
        return AppActionManager._instance;
    }

    /* Public */
    start() {
        this.LOG('starting');

        const callback = (actionEventData) => {
            if (!this._isValidActionEvent(actionEventData)) {
                this.ERR(`onActionStartRequest: invalid payload - ${JSON.stringify(actionEventData)}`);
                return;
            }
            // intent is stringified JSON, needs to be parsed.
            let parsedIntent = {};
            try {
                parsedIntent = JSON.parse(actionEventData.intent);
                this.LOG(`onActionStartRequest: parsed intent string: ` + JSON.stringify(parsedIntent));
            } catch (err) {
                this.ERR(`onActionStartRequest: Failed to parse intent string: ` + err);
                return;
            }
            this._processAction(actionEventData.initiator, parsedIntent, actionEventData.handlerAppId);
        };

        this.AppActionApi.register(callback);
    }

    /* Private */
    _isValidActionEvent(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            this.ERR(`_isValidActionEvent: data is not a valid object`);
            return false;
        }

        const { initiator, intent, handlerAppId } = data;
        const isNonEmptyString = (val) => typeof val === 'string' && val.trim().length > 0;

        return (
            isNonEmptyString(initiator) &&
            isNonEmptyString(intent) &&
            (handlerAppId == null || typeof handlerAppId === 'string')
        );
    }

    _isValidIntent(intent) {
        if (!intent || typeof intent !== 'object' || Array.isArray(intent)) {
            this.ERR(`_isValidIntent: intent is not a valid object`);
            return false;
        }

        const { actionType, actionData, actionContext } = intent;
        const isNonEmptyString = (val) => typeof val === 'string' && val.trim().length > 0;

        return (
            isNonEmptyString(actionType) &&
            (actionData == null || typeof actionData === 'object') &&
            (actionContext == null || typeof actionContext === 'object')
        );
    }

    _processAction(initiator, intent, handlerAppId) {
        if (!this._isValidIntent(intent)) {
            this.ERR(`_processAction: intent is null or undefined or invalid`);
            return;
        }

        const { actionType, actionData, actionContext } = intent;
        this.LOG(`_processAction: actionType=` + actionType);

        switch (actionType) {
            case ActionType.ACTION_APP_LAUNCH:
                this._handleAppLaunch(actionData, initiator, actionContext);
                break;
            case ActionType.ACTION_METRICS_SEND:
                this._handleMetricsSend(actionData, actionContext);
                break;
            case ActionType.ACTION_WATCHHISTORY_SEND:
                this._handleWatchHistorySend(actionData, actionContext);
                break;
            case ActionType.ACTION_DAB_REQUEST:
                this._handleDABRequest(actionData, actionContext);
                break;
            case ActionType.ACTION_APITOKEN_SET:
                this._handleAPITokenSet(actionData, actionContext);
                break;
            case ActionType.ACTION_SIGNEDIN_SET:
                this._handleSignedInSet(actionData, actionContext);
                break;
            case ActionType.ACTION_IDENTIFIER_SET:
                this._handleIdentifierSet(actionData, actionContext);
                break;
            default:
                this.WARN(`_processAction: unknown actionType=` + actionType);
        }
    }

    _handleAppLaunch(actionData, initiator, actionContext) {
        this.LOG(`_handleAppLaunch: ` + (initiator || '') + ' ' + JSON.stringify(actionData));
        if (!initiator || !actionData) {
            this.ERR(`_handleAppLaunch: Missing initiator or actionData`);
            return;
        }
        if ("DIAL" === initiator) {
            if (!actionData.appId || !actionData.intent) {
                this.ERR(`_handleAppLaunch: DIAL - Missing mandatory fields appId or intent`);
                return;
            }
            if (!actionData.intent.context) {
                actionData.intent.context = {
                    source: initiator.toLowerCase()
                };
                this.LOG(`_handleAppLaunch: inserted context for intent: ` + JSON.stringify(actionData.intent));
            }
            DIALManager.get().handleDialLaunchRequest({ id: actionData.appId, intent: actionData.intent })
                .catch(err => this.ERR(`_handleAppLaunch: DIAL launch failed: ${err}`));
        }
    }

    _handleMetricsSend(actionData, actionContext) {
        this.LOG(`_handleMetricsSend: ` + JSON.stringify(actionData));
        // TODO: Delegate to metrics handler
    }

    _handleWatchHistorySend(actionData, actionContext) {
        this.LOG(`_handleWatchHistorySend: ` + JSON.stringify(actionData));
        // TODO: Delegate to watch history handler
    }

    _handleDABRequest(actionData, actionContext) {
        this.LOG(`_handleDABRequest: ` + JSON.stringify(actionData));
        // TODO: Delegate to DABManager for processing
    }

    _handleAPITokenSet(actionData, actionContext) {
        this.LOG(`_handleAPITokenSet: ` + JSON.stringify(actionData));
        // TODO: Handle API token set action
    }

    _handleSignedInSet(actionData, actionContext) {
        this.LOG(`_handleSignedInSet: ` + JSON.stringify(actionData));
        // TODO: Handle signed in state set action
    }

    _handleIdentifierSet(actionData, actionContext) {
        this.LOG(`_handleIdentifierSet: ` + JSON.stringify(actionData));
        // TODO: Handle identifier set action
    }
}

export default AppActionManager.getInstance();
