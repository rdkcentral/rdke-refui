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

import { GLOBALS } from './Config/Config.js'
import PwrMgrApi, { PowerManagerEvent, PowerState } from './api/PowerManagerApi.js';

class PowerManager {
    static _instance = null;
    constructor() {
        if (PowerManager._instance) {
            return PowerManager._instance;
        }
        const logger = (fn, tag) => (...args) => fn(`${tag}${args.join(' ')}`);
        this.callsign = 'org.rdk.PowerManager';
        this.logtag = 'PWRMgr: ';
        this.PwrMgrApi = PwrMgrApi.get();
        this.INFO = logger(console.info, this.logtag);
        this.LOG = logger(console.log, this.logtag);
        this.ERR = logger(console.error, this.logtag);
        this.WARN = logger(console.warn, this.logtag);
        PowerManager._instance = this;
        this.prechangeClientId = null;
        this.currentPowerState = null;
    }

    static getInstance() {
        if (!PowerManager._instance) {
            PowerManager._instance = new PowerManager();
        }
        return PowerManager._instance;
    }

    start() {
        this.LOG('starting');
        this.PwrMgrApi.subscribeToEvents().then(() => {
            // register for PowerManagerEvents
            Object.values(PowerManagerEvent).forEach(eventName => {
                this.PwrMgrApi.register((event, notification) => {
                    this.LOG(`Received ${event}: ${JSON.stringify(notification)}`);
                    switch (event) {
                        case PowerManagerEvent.DEEP_SLEEP_TIMEOUT:
                            // handle deep sleep timeout
                            break;
                        case PowerManagerEvent.NETWORK_STANDBY_MODE_CHANGED:
                            // handle network standby mode changed
                            break;
                        case PowerManagerEvent.POWER_MODE_CHANGED:
                            this.currentPowerState = notification?.newState || this.currentPowerState;
                            break;
                        case PowerManagerEvent.POWER_MODE_PRE_CHANGE:
                            this._processPowerModePreChange(notification);
                            break;
                        case PowerManagerEvent.REBOOT_BEGIN:
                            // TODO: display reboot notification to the user.
                            break;
                        case PowerManagerEvent.THERMAL_MODE_CHANGED:
                        default:
                            this.WARN(`Unhandled event: ${event}`);
                    }
                }, eventName);
            });
        }).catch(err => this.ERR('Failed to subscribe to power manager events: ' + err));

        this.PwrMgrApi.getPowerState().then(state => {
            this.currentPowerState = state?.currentState || PowerState.POWER_STATE_STANDBY;
            this.LOG(`Current power state: ${this.currentPowerState}`);
        }).catch(err => this.ERR('Failed to get current power state: ' + err));

        this.PwrMgrApi.addPowerModePreChangeClient(GLOBALS.selfclientAppName).then(result => {
            if (result && result.clientId) {
                this.prechangeClientId = result.clientId;
                this.LOG(`PowerModePreChangeClient added successfully with clientId: ${this.prechangeClientId}`);
            } else {
                this.WARN('PowerModePreChangeClient returned invalid result: ' + JSON.stringify(result));
            }
        }).catch(err => this.ERR('Failed to add PowerModePreChangeClient: ' + err));
    }

    /** @public */
    turnON(force) {
        if (this.currentPowerState === PowerState.POWER_STATE_ON && !force) {
            return Promise.resolve();
        }
        return this.PwrMgrApi.setPowerState(PowerState.POWER_STATE_ON);
    }

    standby(force) {
        if (this.currentPowerState === PowerState.POWER_STATE_STANDBY && !force) {
            return Promise.resolve();
        }
        return this.PwrMgrApi.setPowerState(PowerState.POWER_STATE_STANDBY);
    }

    sleep(deep) {
        return this.PwrMgrApi.setPowerState(deep ? PowerState.POWER_STATE_DEEP_SLEEP : PowerState.POWER_STATE_LIGHT_SLEEP);
    }

    /** @private */
    _processPowerModePreChange(notification) {
        this.LOG(`Processing power mode pre-change: ${JSON.stringify(notification)}`);
        if (notification && notification.transactionId) {
            const transactionId = notification.transactionId;
            if (this.prechangeClientId !== null) {
                this.PwrMgrApi.powerModePreChangeComplete(this.prechangeClientId, transactionId)
                    .then(result => this.LOG(`Power mode pre-change completed: ${JSON.stringify(result)}`))
                    .catch(err => this.ERR(`Failed to complete power mode pre-change: ${err}`));
            } else {
                this.WARN('No pre-change client ID available to complete power mode pre-change.');
            }
        } else {
            this.WARN('Invalid power mode pre-change notification received.');
        }
    }
}

export default PowerManager.getInstance();
