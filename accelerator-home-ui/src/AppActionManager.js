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
import AppController from './AppController.js'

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
        this.INFO = logger(console.info, this.logtag);
        this.LOG = logger(console.log, this.logtag);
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
            // intent is optional and stringified JSON, needs to be parsed.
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
    _isNonEmptyString(val) {
        return typeof val === 'string' && val.trim().length > 0;
    }

    _isValidObject(val) {
        return val && typeof val === 'object' && !Array.isArray(val);
    }

    /**
     * { initiator: "string" // mandatory, intent: "string" // mandatory, handlerAppId: "string" // optional }
     */
    _isValidActionEvent(data) {
        if (!this._isValidObject(data) || !this._isNonEmptyString(data.initiator) || !this._isNonEmptyString(data.intent)) {
            this.ERR(`_isValidActionEvent: data is not a valid object or missing mandatory fields`);
            return false;
        }

        const { initiator, intent, handlerAppId } = data;

        return (
            this._isNonEmptyString(initiator) &&
            this._isNonEmptyString(intent) &&
            (handlerAppId == null || this._isNonEmptyString(handlerAppId))
        );
    }

    /**
     * { action: "string" // mandatory, data: "object" // optional, context: "object" // optional }
     */
    _isValidIntent(intent) {
        if (!intent || typeof intent !== 'object' || Array.isArray(intent)) {
            this.ERR(`_isValidIntent: intent is not a valid object`);
            this.ERR(`_isValidIntent: intent=` + JSON.stringify(intent));
            return false;
        }

        const { action, data, context } = intent;
        return (
            this._isNonEmptyString(action) &&
            (data == null || this._isValidObject(data)) &&
            (context == null || this._isValidObject(context))
        );
    }

    /**
     * { actionType: "string" // mandatory , actionData: "object" // optional, actionContext: "object" // optional }
     */
    _isFormatValidFireboltAction(data) {
        if (!this._isValidObject(data) || !this._isNonEmptyString(data.actionType)) {
            this.ERR(`_isFormatValidFireboltAction: data is not a valid object or missing mandatory fields`);
            this.ERR(`_isFormatValidFireboltAction: data=` + JSON.stringify(data));
            return false;
        }

        const { actionType, actionData, actionContext } = data;

        return (
            this._isNonEmptyString(actionType) &&
            (actionData == null || this._isValidObject(actionData)) &&
            (actionContext == null || this._isValidObject(actionContext))
        );
    }

    _processAction(initiator, data, handlerAppId) {
        // For testing intent event - trigger an intent.
        if (handlerAppId === 'com.rdkcentral.refui' && data?.action === 'home' && data?.context?.source === 'send-intent') {
            let intent = { action: 'home', context: { source: 'send-intent' }, data: { value: 'received' } };
            this.LOG('_processAction: sending test intent to com.rdkcentral.fbttest:' + JSON.stringify(intent));
            AppController.get().sendIntent('com.rdkcentral.fbttest', intent);
            return;
        }

        if (this._isFormatValidFireboltAction(data)) {
            const { actionType, actionData, actionContext } = data;
            this.LOG(`_processAction: actionType=` + actionType);

            switch (actionType) {
                case ActionType.ACTION_APP_LAUNCH:
                    this._handleLaunchAction(actionData, initiator, actionContext);
                    break;
                case ActionType.ACTION_METRICS_SEND:
                    this._handleMetricsSendAction(actionData, actionContext);
                    break;
                case ActionType.ACTION_WATCHHISTORY_SEND:
                    this._handleWatchHistorySendAction(actionData, actionContext);
                    break;
                case ActionType.ACTION_DAB_REQUEST:
                    this._handleDABRequestAction(actionData, actionContext);
                    break;
                case ActionType.ACTION_APITOKEN_SET:
                    this._handleAPITokenSetAction(actionData, actionContext);
                    break;
                case ActionType.ACTION_SIGNEDIN_SET:
                    this._handleSignedInSetAction(actionData, actionContext);
                    break;
                case ActionType.ACTION_IDENTIFIER_SET:
                    this._handleIdentifierSetAction(actionData, actionContext);
                    break;
                default:
                    this.WARN(`_processAction: unknown actionType=` + actionType);
            }
        }
    }

    /**
     * org.rdk.app.launch actionData format
     * actionData = { appId: string //mandatory, intent: object //mandatory }
     */
    _isValidLaunchActionFormat(actionData) {
        return actionData && typeof actionData.appId === 'string' && typeof actionData.intent === 'object';
    }

    /**
     * org.rdk.app.metrics.send actionData format
     * actionData = { appId: string //mandatory, fireboltMethod: string //mandatory,
     *                environment: string //optional, timestamp: integer //mandatory, payload: object //mandatory }
     */
    _isValidMetricsSendActionFormat(actionData) {
        return actionData && typeof actionData.appId === 'string' && actionData.appId.length > 0 &&
               typeof actionData.fireboltMethod === 'string' && actionData.fireboltMethod.length > 0 &&
               (typeof actionData.environment === 'undefined' || typeof actionData.environment === 'string') &&
               typeof actionData.timestamp === 'number' &&
               typeof actionData.payload === 'object';
    }

    /**
     * org.rdk.dab.request actionData format
     * actionData = { topic: string //mandatory, correlationData: string //mandatory, payload: object //mandatory }
     */
    _isValidDABRequestActionFormat(actionData) {
        return actionData && typeof actionData.topic === 'string' && actionData.topic.length > 0 &&
               typeof actionData.correlationData === 'string' && actionData.correlationData.length > 0 &&
               typeof actionData.payload === 'object';
    }

    /** Various action handlers */
    _handleLaunchAction(actionData, initiator, actionContext) {
        if (!initiator || !actionData || !this._isValidLaunchActionFormat(actionData)) {
            this.ERR(`_handleLaunchAction: Missing initiator or actionData or invalid format`);
            this.ERR(`_handleLaunchAction: initiator=` + (initiator || '') + ', actionData='
                     + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
            return;
        }
        if ("DIAL" === initiator) {
            if (!actionData.intent.context) {
                actionData.intent.context = {
                    source: initiator.toLowerCase()
                };
                this.LOG(`_handleLaunchAction: inserted context for intent: ` + JSON.stringify(actionData.intent));
            }
            DIALManager.get().handleDialLaunchRequest({ id: actionData.appId, intent: actionData.intent })
                .catch(err => this.ERR(`_handleLaunchAction: DIAL launch failed: ${err}`));
        }
    }

    _handleMetricsSendAction(actionData, actionContext) {
        this.LOG(`_handleMetricsSend: ` + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
        // TODO: Delegate to metrics handler
        this.WARN('_handleMetricsSendAction: Not implemented yet.');
    }

    _handleWatchHistorySendAction(actionData, actionContext) {
        this.LOG(`_handleWatchHistorySend: ` + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
        // TODO: Delegate to watch history handler
        this.WARN('_handleWatchHistorySendAction: Not implemented yet.');
    }

    _handleDABRequestAction(actionData, actionContext) {
        if (!actionData || !this._isValidDABRequestActionFormat(actionData)) {
            this.ERR(`_handleDABRequestAction: Missing actionData or invalid format`);
            this.ERR(`_handleDABRequestAction: actionData=` + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
            return;
        }
        // TODO: Delegate to DAB request handler
        this.WARN('_handleDABRequestAction: Not implemented yet.');
    }

    _handleAPITokenSetAction(actionData, actionContext) {
        this.LOG(`_handleAPITokenSet: ` + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
        // TODO: Handle API token set action
        this.WARN('_handleAPITokenSetAction: Not implemented yet.');
    }

    _handleSignedInSetAction(actionData, actionContext) {
        this.LOG(`_handleSignedInSet: ` + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
        // TODO: Handle signed in state set action
        this.WARN('_handleSignedInSetAction: Not implemented yet.');
    }

    _handleIdentifierSetAction(actionData, actionContext) {
        this.LOG(`_handleIdentifierSet: ` + JSON.stringify(actionData) + ', actionContext=' + JSON.stringify(actionContext));
        this.WARN('_handleIdentifierSetAction: Not implemented yet.');
        // TODO: Handle identifier set action
    }
}

export default AppActionManager.getInstance();
