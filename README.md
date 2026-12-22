# Introduction 
TODO: Give a short introduction of your project. Let this section explain the objectives or the motivation behind this project. 

# Getting Started
TODO: Guide users through getting your code up and running on their own system. In this section you can talk about:
1.	Installation process
2.	Software dependencies
3.	Latest releases
4.	API references

# Build and Test
TODO: Describe and show how to build your code and run the tests. 

# Contribute
TODO: Explain how other users and developers can contribute to make your code better. 

If you want to learn more about creating good readme files then refer the following [guidelines](https://docs.microsoft.com/en-us/azure/devops/repos/git/create-a-readme?view=azure-devops). You can also seek inspiration from the below readme files:
- [ASP.NET Core](https://github.com/aspnet/Home)
- [Visual Studio Code](https://github.com/Microsoft/vscode)
- [Chakra Core](https://github.com/Microsoft/ChakraCore)

## Node.js and Docker

Requires Node.js >=24.22.2. Local version managers and CI use `.nvmrc` (24.22.2); npm enforces the minimum via `.npmrc`.

```sh
npm ci
npm run build

docker build -t airightpath-fe .
docker run --rm -p 8080:80 airightpath-fe
```

Open http://localhost:8080. The Docker build uses Node.js 24.22.2 and serves the compiled frontend with Nginx. For staging:

```sh
docker build --build-arg VITE_BUILD_MODE=staging -t airightpath-fe:staging .
```

Vite reads the selected mode environment file at build time. Local environment overrides are excluded from the Docker context.
