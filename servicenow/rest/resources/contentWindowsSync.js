// Nimbus REST resource: POST /v1/content/windows/sync (Content Windows sync). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentWindowsSync', request, response);
})(request, response);
