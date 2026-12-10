/*
 * StudyStream Buddies
 * Copyright (C) 2026 Marlon Paulse
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

(() => {

    function interceptXhr(overrides) {
        const origStatusProperty = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "status");
        const origXhrOpen = XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open = function (method, url, ...rest) {
            const override = overrides.find(o => o.method === method && url.includes(o.urlSnippet));
            this.__responseOverride = override?.status != null ? override : undefined;
            if (override?.responseBodyHandler) {
                this.addEventListener("load", () => {
                    try {
                        override.responseBodyHandler(
                            origStatusProperty.get.call(this),
                            this.getResponseHeader("Content-Type"),
                            this.responseText
                        );
                    } catch (e) {
                        console.error(e);
                    }
                });
            }
            return origXhrOpen.call(this, method, url, ...rest);
        };

        const overrideProperty = (name, applyOverride) => {
            const orig = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, name);
            Object.defineProperty(XMLHttpRequest.prototype, name, {
                configurable: true,
                enumerable: orig.enumerable,
                get() {
                    return this.__responseOverride && this.readyState === XMLHttpRequest.DONE
                        ? applyOverride(this.__responseOverride)
                        : orig.get.call(this);
                },
            });
        };

        overrideProperty("status", (override) => override.status);
    }

    function interceptFetch(overrides) {
        const origFetch = window.fetch;
        window.fetch = async function (input, init) {
            const response = await origFetch.call(this, input, init);
            try {
                const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
                const url = input instanceof Request ? input.url : String(input);
                const override = overrides.find(o => o.method === method && url.includes(o.urlSnippet));
                if (override?.responseBodyHandler) {
                    const clone = response.clone();
                    clone.text().then(text => {
                        try {
                            override.responseBodyHandler(
                                response.status,
                                response.headers.get("Content-Type"),
                                text
                            );
                        } catch (e) {
                            console.error(e);
                        }
                    }).catch(e => console.error(e));
                }
                if (override?.status != null) {
                    const nullBody = [101, 204, 205, 304].includes(override.status);
                    return new Response(nullBody ? null : response.body, {
                        status: override.status,
                        statusText: "",
                        headers: response.headers
                    });
                }
            } catch (e) {
                console.error(e);
            }
            return response;
        };
    }

    window.__ssBuddies ??= {};
    if (window.__ssBuddies.httpHooked) {
        return;
    }
    window.__ssBuddies.httpHooked = true;

    const overrides = [
        {
            method: "POST",
            urlSnippet: "/pin",
            status: 200
        },
        {
            method: "POST",
            urlSnippet: "/view/video-tile",
            status: 204
        },
        {
            method: "POST",
            urlSnippet: "/auth/token/refresh",
            responseBodyHandler: (status, contentType, body) => {
                if (status !== 200 || !contentType?.includes("application/json")) {
                    return;
                }
                body = JSON.parse(body);
                if (typeof body?.token === "string") {
                    window.postMessage({
                        type: "ssBuddiesMsg",
                        msg: {
                            type: "SET_TOKEN",
                            token: body.token
                        }
                    }, window.location.origin);
                }
            }
        },
        {
            method: "PUT",
            urlSnippet: "/auth/me/logout",
            responseBodyHandler: (status) => {
                if (status === 204) {
                    window.postMessage({
                        type: "ssBuddiesMsg",
                        msg: {
                            type: "SET_TOKEN",
                            token: null
                        }
                    }, window.location.origin);
                }

            }
        }
    ]

    interceptXhr(overrides);
    interceptFetch(overrides);
})();
