import http from "http";
import { AppServer } from "./miniHttp";
import reqBody from "./middlewares/req.body";
import resLog from "./middlewares/res.log";
import routes from "./routes/index";
import staticServer from "./staticServer";

export function startAll() {
	startStaticServer();
	startAPIServer();
};

export function startAPIServer() {
	const server = new AppServer();
	server.add(reqBody);
	server.add(resLog);
	server.add(routes);
	server.listen(Number(process.env.API_SERVER_PORT), "localhost", () => {
		console.log(`API server has started! Listening on port ${process.env.API_SERVER_PORT}`);
	});
	return server;
};

export function startStaticServer() {
	const server = http.createServer(staticServer);
	server.listen(Number(process.env.STATIC_SERVER_PORT), "localhost", () => {
		console.log(`Static server has started! Listening on port ${process.env.STATIC_SERVER_PORT}`);
	});
};
